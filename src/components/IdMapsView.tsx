import { useMemo, useState } from 'react';
import { Plus, Trash2, Link2, RefreshCw } from 'lucide-react';
import type { IdMapConfig, MigrationConfig } from '../types/migration';
import { DEFAULT_UUID5_NAMESPACE } from '../lib/presets';
import { generateUuid4, generateUuid5, isValidUuid } from '../lib/transforms';

interface IdMapsViewProps {
  config: MigrationConfig;
  onChange: (next: MigrationConfig) => void;
}

export function IdMapsView({ config, onChange }: IdMapsViewProps) {
  const [sampleInput, setSampleInput] = useState('1, 42, 108');
  const [seedNonce, setSeedNonce] = useState(0);

  const sampleIds = useMemo(
    () =>
      sampleInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6),
    [sampleInput]
  );

  const addMap = () => {
    const idx = config.id_maps.length + 1;
    const newMap: IdMapConfig = {
      name: `entity_id_${idx}`,
      source_table: 'dbo.TablaOrigen',
      source_column: 'Id',
      target_table: 'app_entity',
      target_column: 'id',
      strategy: 'uuid5',
      namespace: null,
    };
    onChange({ ...config, id_maps: [...config.id_maps, newMap] });
  };

  const updateMap = (idx: number, patch: Partial<IdMapConfig>) => {
    const next = config.id_maps.map((m, i) => (i === idx ? { ...m, ...patch } : m));
    onChange({ ...config, id_maps: next });
  };

  const removeMap = (idx: number) => {
    onChange({ ...config, id_maps: config.id_maps.filter((_, i) => i !== idx) });
  };

  const referencesFor = (mapName: string) => {
    const refs: string[] = [];
    config.tables.forEach((t) => {
      t.columns.forEach((c) => {
        if (c.transform === 'id_from_map' && c.map?.map_name === mapName) {
          refs.push(`${t.name}.${c.target}`);
        }
      });
    });
    return refs;
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Mapas de ID y preservación de FKs
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Convierte claves primarias enteras en UUIDs consistentes entre tablas padre e hijas
            mediante tablas persistentes <span className="font-mono text-xs">id_map_&lt;nombre&gt;</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={addMap}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nuevo mapa de ID
        </button>
      </div>

      {/* Empty state */}
      {config.id_maps.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
          <Link2 className="w-8 h-8 text-slate-400 mx-auto" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Aún no hay mapas de ID configurados
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Crea un mapa si tus tablas migran de enteros autoincrementales a UUID y necesitas
              conservar las relaciones de clave foránea.
            </p>
          </div>
          <button
            type="button"
            onClick={addMap}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Crear primer mapa
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Sample ID simulator bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex-1 min-w-[240px]">
              <label
                htmlFor="sample-ids"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Simular IDs de origen (separados por coma)
              </label>
              <input
                id="sample-ids"
                type="text"
                value={sampleInput}
                onChange={(e) => setSampleInput(e.target.value)}
                className="mt-1.5 w-full max-w-sm px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
              />
            </div>
            <button
              type="button"
              onClick={() => setSeedNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Regenerar vista UUIDv4
            </button>
          </div>

          {config.id_maps.map((m, idx) => {
            const refs = referencesFor(m.name);
            const activeNs =
              m.namespace && isValidUuid(m.namespace)
                ? m.namespace
                : isValidUuid(config.options.uuid5_namespace)
                  ? config.options.uuid5_namespace
                  : DEFAULT_UUID5_NAMESPACE;

            return (
              <section
                key={idx}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        Tabla destino: id_map_{m.name || 'sin_nombre'}
                      </p>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {m.name || 'Mapa sin nombre'}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeMap(idx)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Nombre del mapa
                      </label>
                      <input
                        type="text"
                        value={m.name}
                        onChange={(e) => updateMap(idx, { name: e.target.value })}
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Estrategia
                      </label>
                      <select
                        value={m.strategy}
                        onChange={(e) =>
                          updateMap(idx, { strategy: e.target.value as 'uuid5' | 'map' })
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                      >
                        <option value="uuid5">uuid5 (determinista, reproducible)</option>
                        <option value="map">map (UUIDv4 aleatorio persistido)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Namespace UUID (opcional)
                      </label>
                      <input
                        type="text"
                        value={m.namespace ?? ''}
                        onChange={(e) =>
                          updateMap(idx, { namespace: e.target.value || null })
                        }
                        placeholder="Usa el namespace global"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 dark:text-slate-400">
                        Tabla origen
                      </label>
                      <input
                        type="text"
                        value={m.source_table}
                        onChange={(e) => updateMap(idx, { source_table: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 dark:text-slate-400">
                        Columna origen
                      </label>
                      <input
                        type="text"
                        value={m.source_column}
                        onChange={(e) => updateMap(idx, { source_column: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 dark:text-slate-400">
                        Tabla destino
                      </label>
                      <input
                        type="text"
                        value={m.target_table}
                        onChange={(e) => updateMap(idx, { target_table: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 dark:text-slate-400">
                        Columna destino
                      </label>
                      <input
                        type="text"
                        value={m.target_column}
                        onChange={(e) => updateMap(idx, { target_column: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    Columnas que referencian este mapa:{' '}
                    {refs.length > 0 ? (
                      <span className="font-mono text-slate-900 dark:text-slate-200">
                        {refs.join(' · ')}
                      </span>
                    ) : (
                      <span>ninguna columna usa id_from_map con este nombre todavía</span>
                    )}
                  </div>
                </div>

                {/* Preview Table */}
                <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="px-6 py-2.5 font-medium">source_id</th>
                        <th className="px-6 py-2.5 font-medium">target_id generado</th>
                        <th className="px-6 py-2.5 font-medium">Origen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {sampleIds.map((srcId) => {
                        const targetUuid =
                          m.strategy === 'uuid5'
                            ? generateUuid5(activeNs, `${m.name}:${srcId}`)
                            : generateUuid4();
                        return (
                          <tr key={`${srcId}-${seedNonce}`}>
                            <td className="px-6 py-2 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                              {srcId}
                            </td>
                            <td className="px-6 py-2 font-mono text-blue-700 dark:text-blue-400">
                              {targetUuid}
                            </td>
                            <td className="px-6 py-2 text-slate-500 dark:text-slate-400">
                              {m.strategy === 'uuid5'
                                ? 'Determinista (RFC 4122 SHA-1)'
                                : 'Aleatorio persistido en BD'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
