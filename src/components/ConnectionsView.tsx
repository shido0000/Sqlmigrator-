import { useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, RefreshCw } from 'lucide-react';
import type { Dialect, MigrationConfig, MigrationMode, IdStrategy } from '../types/migration';
import { DIALECT_MAP, DIALECTS } from '../lib/presets';
import { generateUuid4, isValidUuid } from '../lib/transforms';

interface ConnectionsViewProps {
  config: MigrationConfig;
  onChange: (next: MigrationConfig) => void;
}

function ConnectionCard({
  role,
  title,
  dialect,
  url,
  onDialectChange,
  onUrlChange,
}: {
  role: 'source' | 'destination';
  title: string;
  dialect: Dialect;
  url: string;
  onDialectChange: (d: Dialect) => void;
  onUrlChange: (url: string) => void;
}) {
  const [showUrl, setShowUrl] = useState(true);
  const info = DIALECT_MAP[dialect];
  const urlValid = url.trim().length > 0 && url.includes('://');

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {role === 'source' ? 'Motor de lectura' : 'Motor de escritura'}
          </p>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {title}
          </h2>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          {urlValid ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                Formato válido
              </span>
            </>
          ) : (
            <>
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                Revisar URL
              </span>
            </>
          )}
        </div>
      </div>

      {/* Selector de dialecto */}
      <div className="space-y-2">
        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
          Dialecto SQL
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {DIALECTS.map((d) => {
            const active = d.id === dialect;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onDialectChange(d.id)}
                className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap truncate ${
                  active
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {d.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* URL */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`url-${role}`}
            className="text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            URL SQLAlchemy
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onUrlChange(info.sampleUrl)}
              className="text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Usar ejemplo
            </button>
            <button
              type="button"
              onClick={() => setShowUrl((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              aria-label={showUrl ? 'Ocultar credenciales' : 'Mostrar URL'}
            >
              {showUrl ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showUrl ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
        </div>
        <input
          id={`url-${role}`}
          type={showUrl ? 'text' : 'password'}
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder={info.sampleUrl}
          className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
        />
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div>
          <dt className="text-slate-500 dark:text-slate-400">Driver requerido</dt>
          <dd className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">{info.driver}</dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400">
            {role === 'destination' ? 'Estrategia upsert' : 'Puerto por defecto'}
          </dt>
          <dd className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
            {role === 'destination' ? info.upsertNote : info.defaultPort || 'Archivo local'}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function ConnectionsView({ config, onChange }: ConnectionsViewProps) {
  const { options } = config;
  const nsValid = isValidUuid(options.uuid5_namespace);

  const updateOptions = <K extends keyof MigrationConfig['options']>(
    key: K,
    value: MigrationConfig['options'][K]
  ) => {
    onChange({
      ...config,
      options: { ...options, [key]: value },
    });
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Conexiones y opciones globales
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Elige cualquier combinación entre SQL Server, PostgreSQL, MySQL, Oracle y SQLite.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ConnectionCard
          role="source"
          title="Base de datos origen"
          dialect={config.source.dialect}
          url={config.source.url}
          onDialectChange={(dialect) =>
            onChange({
              ...config,
              source: { dialect, url: DIALECT_MAP[dialect].sampleUrl },
            })
          }
          onUrlChange={(url) => onChange({ ...config, source: { ...config.source, url } })}
        />

        <ConnectionCard
          role="destination"
          title="Base de datos destino"
          dialect={config.destination.dialect}
          url={config.destination.url}
          onDialectChange={(dialect) =>
            onChange({
              ...config,
              destination: { dialect, url: DIALECT_MAP[dialect].sampleUrl },
            })
          }
          onUrlChange={(url) =>
            onChange({ ...config, destination: { ...config.destination, url } })
          }
        />
      </div>

      {/* Opciones globales */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Parámetros de ejecución
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Se exportan dentro del bloque <span className="font-mono">options</span> en{' '}
            <span className="font-mono">migration.yaml</span>.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Modo */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Modo de ejecución
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['one_shot', 'incremental', 'sync'] as MigrationMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateOptions('mode', mode)}
                  className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    options.mode === mode
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {mode === 'one_shot' ? 'Única' : mode === 'incremental' ? 'Incremental' : 'Sync'}
                </button>
              ))}
            </div>
            {options.mode === 'sync' && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                El modo sync (CDC) está reservado y aún no está implementado en la CLI 0.1.0.
              </p>
            )}
          </div>

          {/* Batch size */}
          <div className="space-y-2">
            <label
              htmlFor="batch-size"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tamaño de lote (batch_size)
            </label>
            <input
              id="batch-size"
              type="number"
              min={1}
              step={500}
              value={options.batch_size}
              onChange={(e) =>
                updateOptions('batch_size', Math.max(1, Number(e.target.value) || 1))
              }
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
            />
            <div className="flex items-center gap-3 text-xs">
              {[1000, 5000, 10000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => updateOptions('batch_size', val)}
                  className="text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 font-mono tabular-nums cursor-pointer"
                >
                  {val.toLocaleString('es-ES')}
                </button>
              ))}
            </div>
          </div>

          {/* Estrategia ID */}
          <div className="space-y-2">
            <label
              htmlFor="id-strategy"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Estrategia de IDs por defecto
            </label>
            <select
              id="id-strategy"
              value={options.id_strategy}
              onChange={(e) => updateOptions('id_strategy', e.target.value as IdStrategy)}
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
            >
              <option value="uuid5">uuid5 (determinista, recomendada)</option>
              <option value="map">map (UUIDv4 persistido)</option>
              <option value="preserve">preserve (conservar original)</option>
            </select>
          </div>
        </div>

        {/* Namespace UUID5 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="uuid5-ns"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Namespace UUIDv5 global
            </label>
            <button
              type="button"
              onClick={() => updateOptions('uuid5_namespace', generateUuid4())}
              className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Generar nuevo UUID
            </button>
          </div>
          <input
            id="uuid5-ns"
            type="text"
            value={options.uuid5_namespace}
            onChange={(e) => updateOptions('uuid5_namespace', e.target.value)}
            className={`w-full px-3.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 ${
              nsValid
                ? 'border-slate-200 dark:border-slate-700 focus:ring-blue-600/40 focus:border-blue-600'
                : 'border-red-500 focus:ring-red-500/40'
            }`}
          />
          {!nsValid && (
            <p className="text-xs text-red-600 dark:text-red-400">
              Debe ser un UUID válido de 36 caracteres.
            </p>
          )}
        </div>

        {/* Switches */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <label className="flex items-start justify-between gap-4 p-4 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Deshabilitar constraints durante la carga
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Destino ({DIALECT_MAP[config.destination.dialect].label}):{' '}
                <span className="font-mono">
                  {DIALECT_MAP[config.destination.dialect].constraintsNote}
                </span>
              </p>
            </div>
            <input
              type="checkbox"
              checked={options.disable_constraints}
              onChange={(e) => updateOptions('disable_constraints', e.target.checked)}
              className="mt-1 h-4 w-4 accent-blue-700 cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-4 p-4 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Validar conteos al finalizar
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Ejecuta automáticamente <span className="font-mono">SELECT COUNT(*)</span> en
                origen y destino al terminar <span className="font-mono">sqlmigrator run</span>.
              </p>
            </div>
            <input
              type="checkbox"
              checked={options.validate}
              onChange={(e) => updateOptions('validate', e.target.checked)}
              className="mt-1 h-4 w-4 accent-blue-700 cursor-pointer shrink-0"
            />
          </label>
        </div>
      </section>
    </div>
  );
}
