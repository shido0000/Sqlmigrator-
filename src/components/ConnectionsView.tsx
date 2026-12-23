import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileUp,
  Loader2,
  RefreshCw,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  Dialect,
  IdStrategy,
  MigrationConfig,
  MigrationMode,
  UploadedDatabasesState,
  UploadedDbInfo,
} from '../types/migration';
import { DIALECT_MAP, DIALECTS } from '../lib/presets';
import { formatBytes } from '../lib/discovery';
import { generateUuid4, isValidUuid } from '../lib/transforms';

interface ConnectionsViewProps {
  config: MigrationConfig;
  uploadedDbs: UploadedDatabasesState;
  uploadingRole: 'source' | 'destination' | null;
  uploadError: string | null;
  onChange: (next: MigrationConfig) => void;
  onUploadDatabase: (role: 'source' | 'destination', file: File) => Promise<void>;
  onRemoveUploadedDatabase: (role: 'source' | 'destination') => Promise<void>;
  onAutoMapFromUploaded: () => void;
}

function ConnectionCard({
  role,
  title,
  dialect,
  url,
  uploadedInfo,
  isUploading,
  onDialectChange,
  onUrlChange,
  onUploadFile,
  onRemoveUpload,
}: {
  role: 'source' | 'destination';
  title: string;
  dialect: Dialect;
  url: string;
  uploadedInfo: UploadedDbInfo | null;
  isUploading: boolean;
  onDialectChange: (d: Dialect) => void;
  onUrlChange: (url: string) => void;
  onUploadFile: (file: File) => Promise<void>;
  onRemoveUpload: () => Promise<void>;
}) {
  const [showUrl, setShowUrl] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const info = DIALECT_MAP[dialect];
  const urlValid = url.trim().length > 0 && url.includes('://');

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) {
      void onUploadFile(file);
    }
  };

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
          {uploadedInfo ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                Archivo cargado
              </span>
            </>
          ) : urlValid ? (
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

      {/* Subida directa de archivo de base de datos */}
      <div className="space-y-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".db,.sqlite,.sqlite3,.sql"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />

        {uploadedInfo ? (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {uploadedInfo.fileName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {uploadedInfo.fileType === 'sqlite' ? 'SQLite' : 'Script SQL'} ·{' '}
                  {formatBytes(uploadedInfo.sizeBytes)} · {uploadedInfo.tables.length}{' '}
                  {uploadedInfo.tables.length === 1 ? 'tabla' : 'tablas'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Reemplazar
                </button>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => void onRemoveUpload()}
                  aria-label="Quitar base subida"
                  className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-1.5 max-h-36 overflow-y-auto">
              {uploadedInfo.tables.map((t) => (
                <div
                  key={t.name}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                    {t.name}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0">
                    {t.columns.length} cols · {t.rowCount} filas
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
            className={`p-4 rounded-lg border border-dashed transition-colors text-center ${
              isDragging
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50'
            }`}
          >
            <div className="flex flex-col items-center gap-2">
              {isUploading ? (
                <Loader2 className="w-5 h-5 text-blue-700 dark:text-blue-400 animate-spin" />
              ) : (
                <FileUp className="w-5 h-5 text-slate-400" />
              )}
              <div className="text-xs text-slate-600 dark:text-slate-400">
                {isUploading
                  ? 'Inspeccionando esquema de la base de datos...'
                  : 'Arrastra tu archivo .db, .sqlite o .sql aquí, o'}
              </div>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-600 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Subir base de datos {role === 'source' ? 'origen' : 'destino'}
              </button>
            </div>
          </div>
        )}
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

export function ConnectionsView({
  config,
  uploadedDbs,
  uploadingRole,
  uploadError,
  onChange,
  onUploadDatabase,
  onRemoveUploadedDatabase,
  onAutoMapFromUploaded,
}: ConnectionsViewProps) {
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

  const hasUploadedSource = Boolean(uploadedDbs.source && uploadedDbs.source.tables.length > 0);
  const hasUploadedDest = Boolean(
    uploadedDbs.destination && uploadedDbs.destination.tables.length > 0
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Conexiones y bases de datos
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Sube tus archivos SQLite (<span className="font-mono text-xs">.db/.sqlite</span>) o dumps{' '}
          <span className="font-mono text-xs">.sql</span> para inspeccionar tablas y empezar a
          mapear, o conecta motores externos por URL.
        </p>
      </div>

      {uploadError && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{uploadError}</span>
        </div>
      )}

      {(hasUploadedSource || hasUploadedDest) && (
        <section className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Esquemas listos para mapear
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              {hasUploadedSource
                ? `Origen: ${uploadedDbs.source!.fileName} (${uploadedDbs.source!.tables.length} tablas)`
                : 'Origen pendiente de subir'}
              {' · '}
              {hasUploadedDest
                ? `Destino: ${uploadedDbs.destination!.fileName} (${uploadedDbs.destination!.tables.length} tablas)`
                : 'Destino opcional (se creará automáticamente si no lo subes)'}
            </p>
          </div>
          {hasUploadedSource && (
            <button
              type="button"
              onClick={onAutoMapFromUploaded}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Auto-mapear y empezar a mapear
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ConnectionCard
          role="source"
          title="Base de datos origen"
          dialect={config.source.dialect}
          url={config.source.url}
          uploadedInfo={uploadedDbs.source}
          isUploading={uploadingRole === 'source'}
          onDialectChange={(dialect) =>
            onChange({
              ...config,
              source: { dialect, url: DIALECT_MAP[dialect].sampleUrl },
            })
          }
          onUrlChange={(url) => onChange({ ...config, source: { ...config.source, url } })}
          onUploadFile={(file) => onUploadDatabase('source', file)}
          onRemoveUpload={() => onRemoveUploadedDatabase('source')}
        />

        <ConnectionCard
          role="destination"
          title="Base de datos destino"
          dialect={config.destination.dialect}
          url={config.destination.url}
          uploadedInfo={uploadedDbs.destination}
          isUploading={uploadingRole === 'destination'}
          onDialectChange={(dialect) =>
            onChange({
              ...config,
              destination: { dialect, url: DIALECT_MAP[dialect].sampleUrl },
            })
          }
          onUrlChange={(url) =>
            onChange({ ...config, destination: { ...config.destination, url } })
          }
          onUploadFile={(file) => onUploadDatabase('destination', file)}
          onRemoveUpload={() => onRemoveUploadedDatabase('destination')}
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
