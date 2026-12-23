import { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Copy, AlertTriangle } from 'lucide-react';
import type { AppSection, Dialect, MigrationConfig, ValidationIssue } from '../types/migration';
import { DIALECTS, DIALECT_MAP } from '../lib/presets';
import { generateCliCommands } from '../lib/yaml';

interface WizardViewProps {
  config: MigrationConfig;
  issues: ValidationIssue[];
  onChange: (next: MigrationConfig) => void;
  onNavigate: (section: AppSection) => void;
  onCopy: (text: string, label: string) => void;
}

const STEPS = [
  { number: 1, title: 'Conexiones', subtitle: 'Elige motores origen y destino' },
  { number: 2, title: 'Auto-descubrimiento', subtitle: 'Genera YAML base con discover' },
  { number: 3, title: 'Mapeo e IDs', subtitle: 'Revisa tablas, split/merge y FKs' },
  { number: 4, title: 'Validación', subtitle: 'Comprueba reglas de configuración' },
  { number: 5, title: 'Exportar y ejecutar', subtitle: 'Descarga YAML y corre la CLI' },
];

export function WizardView({
  config,
  issues,
  onChange,
  onNavigate,
  onCopy,
}: WizardViewProps) {
  const [step, setStep] = useState(1);
  const commands = generateCliCommands(config);
  const errors = issues.filter((i) => i.severity === 'error');

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Asistente guiado paso a paso
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Recorre los 5 pasos del flujo recomendado de sqlmigrator para dejar tu migración lista.
        </p>
      </div>

      {/* Progress steps */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        {STEPS.map((item) => {
          const active = step === item.number;
          const completed = step > item.number;
          return (
            <button
              key={item.number}
              type="button"
              onClick={() => setStep(item.number)}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-950/30'
                  : completed
                    ? 'border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                0{item.number}. {item.title}
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 truncate">
                {item.subtitle}
              </p>
            </button>
          );
        })}
      </div>

      {/* Step Body */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-8 space-y-6">
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Paso 1 — Selecciona los motores origen y destino
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Las URLs y el comando de instalación de drivers se adaptan automáticamente.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Origen
                </label>
                <select
                  value={config.source.dialect}
                  onChange={(e) => {
                    const d = e.target.value as Dialect;
                    onChange({
                      ...config,
                      source: { dialect: d, url: DIALECT_MAP[d].sampleUrl },
                    });
                  }}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {DIALECTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} ({d.driver})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={config.source.url}
                  onChange={(e) =>
                    onChange({ ...config, source: { ...config.source, url: e.target.value } })
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Destino
                </label>
                <select
                  value={config.destination.dialect}
                  onChange={(e) => {
                    const d = e.target.value as Dialect;
                    onChange({
                      ...config,
                      destination: { dialect: d, url: DIALECT_MAP[d].sampleUrl },
                    });
                  }}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {DIALECTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} ({d.driver})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={config.destination.url}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      destination: { ...config.destination, url: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Paso 2 — Instala drivers y ejecuta discover
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Si ya tienes las tablas creadas en ambos motores, <span className="font-mono">discover</span>{' '}
              inspecciona sus esquemas y genera un YAML base con las columnas coincidentes y la
              lista <span className="font-mono">_not_mapped</span>.
            </p>
            {[
              { label: '1. Instalar drivers', cmd: commands.install },
              { label: '2. Auto-descubrir esquemas', cmd: commands.discover },
            ].map((item) => (
              <div
                key={item.label}
                className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {item.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(item.cmd, item.label)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar
                  </button>
                </div>
                <pre className="text-xs font-mono text-slate-900 dark:text-slate-100 overflow-x-auto">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Paso 3 — Revisa tablas, transformaciones e id_maps
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Actualmente tienes <span className="font-mono tabular-nums">{config.tables.length}</span>{' '}
              tareas de tabla y <span className="font-mono tabular-nums">{config.id_maps.length}</span>{' '}
              mapas de ID configurados.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => onNavigate('tables')}
                className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-600 transition-colors cursor-pointer"
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ir al mapeo visual de tablas
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Ajusta renombres, transformaciones, split/merge y claves upsert.
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('idmaps')}
                className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-600 transition-colors cursor-pointer"
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ir a mapas de ID (FKs)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Configura estrategias uuid5 o map para preservar relaciones.
                </p>
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Paso 4 — Verifica la validez de la configuración
            </h2>
            {errors.length === 0 ? (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-emerald-900 dark:text-emerald-200">
                    La configuración no tiene errores bloqueantes
                  </p>
                  <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                    Puedes simular la migración o continuar al paso de exportación.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {errors.map((err, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <span className="font-mono font-semibold">{err.scope}</span>: {err.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Paso 5 — Ejecuta directamente o exporta el YAML
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Puedes ejecutar la migración directamente dentro de esta misma interfaz sin
              descargar archivos, o bien exportar <span className="font-mono">migration.yaml</span>{' '}
              para correrla en tu terminal:
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('run')}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                Ejecutar ahora en la interfaz
              </button>
              <button
                type="button"
                onClick={() => onNavigate('yaml')}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                Ver YAML y comandos
              </button>
            </div>
            {[
              { label: 'Validar conteos', cmd: commands.validate },
              { label: 'Ejecutar migración', cmd: commands.run },
            ].map((item) => (
              <div
                key={item.label}
                className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {item.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(item.cmd, item.label)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar
                  </button>
                </div>
                <pre className="text-xs font-mono text-slate-900 dark:text-slate-100">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        )}

        {/* Footer nav */}
        <div className="flex items-center justify-between pt-5 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Anterior
          </button>
          <button
            type="button"
            disabled={step === 5}
            onClick={() => setStep((s) => Math.min(5, s + 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            Siguiente
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
