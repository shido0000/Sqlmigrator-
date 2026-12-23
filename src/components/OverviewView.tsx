import { ArrowRight, CheckCircle2, Database, Layers, Play, SlidersHorizontal, AlertTriangle } from 'lucide-react';
import type { AppSection, MigrationConfig, ValidationIssue } from '../types/migration';
import { DIALECT_MAP, PRESETS } from '../lib/presets';

const HERO_IMAGE = '/src/assets/images/sqlmigrator_hero_pipeline_1798026202075.jpg';

interface OverviewViewProps {
  config: MigrationConfig;
  issues: ValidationIssue[];
  onSelectPreset: (presetId: string) => void;
  onNavigate: (section: AppSection) => void;
  onOpenTable: (index: number) => void;
  onRunSimulation: () => void;
}

export function OverviewView({
  config,
  issues,
  onSelectPreset,
  onNavigate,
  onOpenTable,
  onRunSimulation,
}: OverviewViewProps) {
  const srcInfo = DIALECT_MAP[config.source.dialect];
  const dstInfo = DIALECT_MAP[config.destination.dialect];

  const totalDestinations = config.tables.reduce(
    (sum, t) => sum + (t.mode === 'split' ? (t.destinations?.length ?? 0) : t.destination ? 1 : 0),
    0
  );
  const totalColumns = config.tables.reduce((sum, t) => sum + t.columns.length, 0);
  const errorCount = issues.filter((i) => i.severity === 'error').length;

  return (
    <div className="space-y-8">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 items-stretch bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Estudio visual · {srcInfo.label} hacia {dstInfo.label}
            </p>
            <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight [text-wrap:balance]">
              Diseña y valida migraciones entre bases de datos sin escribir scripts frágiles
            </h1>
            <p className="text-sm lg:text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
              Sube tus propias bases de datos (.db o .sql), mapea tablas y columnas visualmente, y
              ejecuta la migración con transformaciones, split, JOIN y mapas de ID sin descargar
              YAML.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onRunSimulation}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              Ejecutar migración ahora
            </button>
            <button
              type="button"
              onClick={() => onNavigate('connections')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Database className="w-4 h-4" />
              Subir bases (.db / .sql)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('wizard')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Asistente guiado
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[240px] bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <img
            src={HERO_IMAGE}
            alt="Arquitectura de migración entre dos motores de bases de datos"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
        </div>
      </section>

      {/* Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-6">
          <p className="text-xs text-slate-500 dark:text-slate-400">Tablas configuradas</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {config.tables.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Modo {config.options.mode}
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs text-slate-500 dark:text-slate-400">Destinos finales</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {totalDestinations}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Lotes de {config.options.batch_size.toLocaleString('es-ES')} filas
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs text-slate-500 dark:text-slate-400">Columnas mapeadas</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {totalColumns}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {config.id_maps.length} mapas de ID activos
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs text-slate-500 dark:text-slate-400">Estado del esquema</p>
          <div className="mt-2 flex items-center gap-2">
            {errorCount === 0 ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xl font-semibold text-emerald-700 dark:text-emerald-400">
                  Listo
                </span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
                <span className="text-xl font-semibold text-red-700 dark:text-red-400 font-mono tabular-nums">
                  {errorCount} {errorCount === 1 ? 'error' : 'errores'}
                </span>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {issues.length} avisos en total
          </p>
        </div>
      </section>

      {/* Pipeline Visual */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Flujo de ejecución configurado
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Cada etapa refleja la configuración activa de este proyecto.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('connections')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Ajustar conexiones
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {[
            {
              step: '01. Origen',
              title: srcInfo.label,
              meta: srcInfo.driver,
              action: () => onNavigate('connections'),
            },
            {
              step: '02. Extracción',
              title: config.options.mode === 'incremental' ? 'Por watermark' : 'Lectura completa',
              meta: `${config.tables.length} tareas`,
              action: () => onNavigate('tables'),
            },
            {
              step: '03. Transformación',
              title: 'Reglas e id_maps',
              meta: `${totalColumns} columnas · ${config.id_maps.length} mapas`,
              action: () => onNavigate('idmaps'),
            },
            {
              step: '04. Carga',
              title: dstInfo.label,
              meta: config.options.disable_constraints ? 'Sin FKs durante carga' : 'FKs activas',
              action: () => onNavigate('connections'),
            },
            {
              step: '05. Validación',
              title: config.options.validate ? 'Conteo automático' : 'Manual bajo demanda',
              meta: 'Origen vs destino',
              action: () => onNavigate('validation'),
            },
          ].map((stage) => (
            <button
              key={stage.step}
              type="button"
              onClick={stage.action}
              className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50/70 dark:bg-slate-800/40 transition-colors cursor-pointer"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{stage.step}</p>
              <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {stage.title}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                {stage.meta}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Presets */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Plantillas de inicio rápido
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Carga uno de los ejemplos reales de sqlmigrator para adaptarlo a tus esquemas.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset.id)}
              className="text-left p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-600 dark:hover:border-blue-500 rounded-xl transition-colors cursor-pointer flex flex-col justify-between gap-4"
            >
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{preset.routeLabel}</p>
                <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                  {preset.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {preset.summary}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400">
                Cargar plantilla
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Active Tables Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Tablas configuradas en el plan actual
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tables')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Editar mapeos
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <th className="px-6 py-3 font-medium">Tarea</th>
                <th className="px-6 py-3 font-medium">Origen</th>
                <th className="px-6 py-3 font-medium">Destino(s)</th>
                <th className="px-6 py-3 font-medium">Modo</th>
                <th className="px-6 py-3 font-medium text-right">Columnas</th>
                <th className="px-6 py-3 font-medium text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {config.tables.map((t, idx) => (
                <tr
                  key={`${t.name}-${idx}`}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {t.name}
                  </td>
                  <td className="px-6 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                    {t.source}
                  </td>
                  <td className="px-6 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                    {t.mode === 'split'
                      ? (t.destinations ?? []).map((d) => d.name).join(', ') || '—'
                      : t.destination || '—'}
                  </td>
                  <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                    {t.mode === 'split' ? 'Split (1→N)' : t.source_query ? 'Merge (JOIN)' : 'Merge (1→1)'}
                    {' · '}
                    {t.on_conflict}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                    {t.columns.length}
                  </td>
                  <td className="px-6 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenTable(idx)}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
