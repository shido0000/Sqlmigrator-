import { useMemo, useState } from 'react';
import { Copy, Plus, Search, Trash2, X, Wand2 } from 'lucide-react';
import type {
  ColumnMap,
  ConflictStrategy,
  MigrationConfig,
  TableMap,
  TableMode,
  TransformName,
} from '../types/migration';
import { TRANSFORMS } from '../lib/presets';
import { applyClientTransform, sampleValueForColumn } from '../lib/transforms';
import { extractSqlAliases } from '../lib/yaml';

interface TablesMapperViewProps {
  config: MigrationConfig;
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  onChange: (next: MigrationConfig) => void;
}

export function TablesMapperView({
  config,
  selectedIndex,
  onSelectIndex,
  onChange,
}: TablesMapperViewProps) {
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | TableMode>('all');
  const [newKeyInput, setNewKeyInput] = useState('');
  const [sampleOverrides, setSampleOverrides] = useState<Record<string, string>>({});

  const filteredIndices = useMemo(() => {
    return config.tables
      .map((table, index) => ({ table, index }))
      .filter(({ table }) => {
        if (modeFilter !== 'all' && table.mode !== modeFilter) return false;
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          table.name.toLowerCase().includes(q) ||
          table.source.toLowerCase().includes(q) ||
          (table.destination ?? '').toLowerCase().includes(q)
        );
      });
  }, [config.tables, modeFilter, search]);

  const activeTable = config.tables[selectedIndex] ?? null;

  const updateTable = (idx: number, patch: Partial<TableMap>) => {
    const nextTables = config.tables.map((t, i) => (i === idx ? { ...t, ...patch } : t));
    onChange({ ...config, tables: nextTables });
  };

  const addTable = () => {
    const nextNum = config.tables.length + 1;
    const created: TableMap = {
      name: `tabla_${nextNum}`,
      source: `dbo.Origen${nextNum}`,
      destination: `app_table_${nextNum}`,
      mode: 'merge',
      destinations: null,
      source_query: null,
      where: null,
      watermark_column: null,
      key: ['id'],
      on_conflict: 'upsert',
      columns: [
        { source: 'Id', target: 'id', transform: null, map: null },
        { source: 'Nombre', target: 'name', transform: 'trim', map: null },
      ],
    };
    const nextTables = [...config.tables, created];
    onChange({ ...config, tables: nextTables });
    onSelectIndex(nextTables.length - 1);
  };

  const duplicateTable = (idx: number) => {
    const original = config.tables[idx];
    if (!original) return;
    const copy: TableMap = {
      ...structuredClone(original),
      name: `${original.name}_copia`,
    };
    const nextTables = [...config.tables, copy];
    onChange({ ...config, tables: nextTables });
    onSelectIndex(nextTables.length - 1);
  };

  const deleteTable = (idx: number) => {
    const nextTables = config.tables.filter((_, i) => i !== idx);
    onChange({ ...config, tables: nextTables });
    onSelectIndex(Math.max(0, Math.min(idx, nextTables.length - 1)));
  };

  const switchMode = (idx: number, mode: TableMode) => {
    const t = config.tables[idx];
    if (!t || t.mode === mode) return;
    if (mode === 'split') {
      updateTable(idx, {
        mode: 'split',
        destination: null,
        destinations:
          t.destinations && t.destinations.length > 0
            ? t.destinations
            : [
                { name: `${t.destination || 'app_table'}_active`, where: 'status IN (1, 2)' },
                { name: `${t.destination || 'app_table'}_history`, where: 'status = 3' },
              ],
      });
    } else {
      const firstDest = t.destinations?.[0]?.name ?? 'app_table';
      updateTable(idx, { mode: 'merge', destination: firstDest, destinations: null });
    }
  };

  const updateColumn = (colIdx: number, patch: Partial<ColumnMap>) => {
    if (!activeTable) return;
    const nextCols = activeTable.columns.map((c, i) =>
      i === colIdx ? { ...c, ...patch } : c
    );
    updateTable(selectedIndex, { columns: nextCols });
  };

  const addColumn = () => {
    if (!activeTable) return;
    const nextCols: ColumnMap[] = [
      ...activeTable.columns,
      { source: 'nueva_col', target: 'new_col', transform: null, map: null },
    ];
    updateTable(selectedIndex, { columns: nextCols });
  };

  const removeColumn = (colIdx: number) => {
    if (!activeTable) return;
    updateTable(selectedIndex, {
      columns: activeTable.columns.filter((_, i) => i !== colIdx),
    });
  };

  const handleTransformChange = (colIdx: number, transformVal: string) => {
    const transform = (transformVal || null) as TransformName | null;
    let defaultMap: Record<string, unknown> | null = null;
    if (transform === 'default') defaultMap = { value: '' };
    if (transform === 'enum_map') defaultMap = { map: { A: 'activo', I: 'inactivo' }, default: 'otro' };
    if (transform === 'id_from_map') {
      defaultMap = { map_name: config.id_maps[0]?.name ?? '' };
    }
    if (transform === 'uuid5') defaultMap = { prefix: '' };
    if (transform === 'now') defaultMap = { preserve_if_set: false };
    updateColumn(colIdx, { transform, map: defaultMap });
  };

  const addKeyColumn = () => {
    if (!activeTable) return;
    const cleaned = newKeyInput.trim();
    if (!cleaned || activeTable.key.includes(cleaned)) return;
    updateTable(selectedIndex, { key: [...activeTable.key, cleaned] });
    setNewKeyInput('');
  };

  const applyAliasesFromQuery = () => {
    if (!activeTable?.source_query) return;
    const aliases = extractSqlAliases(activeTable.source_query);
    if (aliases.length === 0) return;
    const nextCols: ColumnMap[] = aliases.map((alias) => ({
      source: alias,
      target: alias.toLowerCase(),
      transform: null,
      map: null,
    }));
    updateTable(selectedIndex, { columns: nextCols });
  };

  const transformCtx = useMemo(
    () => ({
      defaultNamespace: config.options.uuid5_namespace,
      idMaps: config.id_maps,
      lookupCache: new Map<string, string>(),
    }),
    [config.options.uuid5_namespace, config.id_maps]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Tablas y mapeo visual
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Configura renombres, transformaciones por columna, divisiones split y consultas JOIN.
          </p>
        </div>
        <button
          type="button"
          onClick={addTable}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nueva tabla
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Lista izquierda */}
        <aside className="xl:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 space-y-3 border-b border-slate-200 dark:border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tabla..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
              />
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['all', 'merge', 'split'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModeFilter(m)}
                  className={`py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    modeFilter === m
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m === 'all' ? 'Todas' : m === 'merge' ? 'Merge' : 'Split'}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[540px] overflow-y-auto">
            {filteredIndices.length === 0 ? (
              <p className="p-5 text-xs text-slate-500 dark:text-slate-400 text-center">
                No hay tablas que coincidan con el filtro.
              </p>
            ) : (
              filteredIndices.map(({ table, index }) => {
                const isActive = index === selectedIndex;
                return (
                  <button
                    key={`${table.name}-${index}`}
                    type="button"
                    onClick={() => onSelectIndex(index)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50/80 dark:bg-blue-950/30 text-blue-900 dark:text-blue-200'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <p className="text-sm font-medium truncate">{table.name || '(sin nombre)'}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate font-mono">
                      {table.source} · {table.mode} · {table.columns.length} cols
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Editor derecho */}
        <div className="xl:col-span-9 space-y-6">
          {!activeTable ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No hay ninguna tabla seleccionada.
              </p>
              <button
                type="button"
                onClick={addTable}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Agregar tabla
              </button>
            </div>
          ) : (
            <>
              {/* Cabecera y configuración de tabla */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => switchMode(selectedIndex, 'merge')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                        activeTable.mode === 'merge'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Merge (1→1 o JOIN)
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode(selectedIndex, 'split')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                        activeTable.mode === 'split'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Split (1→N)
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => duplicateTable(selectedIndex)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTable(selectedIndex)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nombre de la tarea
                    </label>
                    <input
                      type="text"
                      value={activeTable.name}
                      onChange={(e) => updateTable(selectedIndex, { name: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Tabla origen
                    </label>
                    <input
                      type="text"
                      value={activeTable.source}
                      onChange={(e) => updateTable(selectedIndex, { source: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Conflicto (on_conflict)
                    </label>
                    <select
                      value={activeTable.on_conflict}
                      onChange={(e) =>
                        updateTable(selectedIndex, {
                          on_conflict: e.target.value as ConflictStrategy,
                        })
                      }
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      <option value="upsert">upsert (idempotente)</option>
                      <option value="insert">insert (inserción plana)</option>
                      <option value="ignore">ignore (omitir duplicados)</option>
                    </select>
                  </div>
                </div>

                {/* Merge destination vs Split destinations */}
                {activeTable.mode === 'merge' ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Tabla destino
                      </label>
                      <input
                        type="text"
                        value={activeTable.destination ?? ''}
                        onChange={(e) =>
                          updateTable(selectedIndex, { destination: e.target.value })
                        }
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Filtro origen (where opcional)
                      </label>
                      <input
                        type="text"
                        value={activeTable.where ?? ''}
                        onChange={(e) =>
                          updateTable(selectedIndex, { where: e.target.value || null })
                        }
                        placeholder="Ej: Eliminado = 0"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Watermark incremental
                      </label>
                      <input
                        type="text"
                        value={activeTable.watermark_column ?? ''}
                        onChange={(e) =>
                          updateTable(selectedIndex, {
                            watermark_column: e.target.value || null,
                          })
                        }
                        placeholder="Ej: UpdatedAt"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Destinos del split (cada uno con su condición WHERE)
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          updateTable(selectedIndex, {
                            destinations: [
                              ...(activeTable.destinations ?? []),
                              {
                                name: `destino_${(activeTable.destinations?.length ?? 0) + 1}`,
                                where: '',
                              },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir destino
                      </button>
                    </div>
                    <div className="space-y-2">
                      {(activeTable.destinations ?? []).map((dest, dIdx) => (
                        <div key={dIdx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            value={dest.name}
                            onChange={(e) => {
                              const nextDests = (activeTable.destinations ?? []).map((item, i) =>
                                i === dIdx ? { ...item, name: e.target.value } : item
                              );
                              updateTable(selectedIndex, { destinations: nextDests });
                            }}
                            placeholder="Nombre tabla destino"
                            className="md:col-span-5 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={dest.where ?? ''}
                            onChange={(e) => {
                              const nextDests = (activeTable.destinations ?? []).map((item, i) =>
                                i === dIdx ? { ...item, where: e.target.value || null } : item
                              );
                              updateTable(selectedIndex, { destinations: nextDests });
                            }}
                            placeholder="WHERE (ej: Status IN (1, 2))"
                            className="md:col-span-6 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateTable(selectedIndex, {
                                destinations: (activeTable.destinations ?? []).filter(
                                  (_, i) => i !== dIdx
                                ),
                              })
                            }
                            aria-label="Eliminar destino"
                            className="md:col-span-1 inline-flex items-center justify-center p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Claves (key) */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Columnas clave en destino (key para upsert)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeTable.key.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() =>
                          updateTable(selectedIndex, {
                            key: activeTable.key.filter((item) => item !== k),
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-md hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                      >
                        {k}
                        <X className="w-3 h-3" />
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newKeyInput}
                        onChange={(e) => setNewKeyInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addKeyColumn();
                          }
                        }}
                        placeholder="Agregar clave..."
                        className="w-32 px-2.5 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={addKeyColumn}
                        className="px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-md cursor-pointer"
                      >
                        Añadir
                      </button>
                    </div>
                  </div>
                </div>

                {/* source_query opcional */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      source_query personalizada (opcional para JOINs)
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          updateTable(selectedIndex, {
                            source_query: `SELECT\n    a.Id AS id,\n    b.Email AS user_email\nFROM ${activeTable.source} a\nINNER JOIN dbo.Clientes b ON b.Id = a.ClienteId`,
                          })
                        }
                        className="text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Insertar plantilla JOIN
                      </button>
                      {activeTable.source_query && (
                        <button
                          type="button"
                          onClick={applyAliasesFromQuery}
                          className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          Detectar columnas
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={activeTable.source_query ?? ''}
                    onChange={(e) =>
                      updateTable(selectedIndex, { source_query: e.target.value || null })
                    }
                    placeholder="Si se deja vacío, sqlmigrator genera SELECT automático desde la tabla origen."
                    className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>
              </section>

              {/* Matriz de columnas + vista previa en vivo */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Mapeo de columnas y vista previa en vivo
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Edita el valor de ejemplo para comprobar el resultado real de cada transformación.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addColumn}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir columna
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400">
                        <th className="px-4 py-3 font-medium">Origen (source)</th>
                        <th className="px-4 py-3 font-medium">Destino (target)</th>
                        <th className="px-4 py-3 font-medium">Transformación</th>
                        <th className="px-4 py-3 font-medium">Parámetro</th>
                        <th className="px-4 py-3 font-medium">Muestra</th>
                        <th className="px-4 py-3 font-medium">Resultado</th>
                        <th className="px-3 py-3 font-medium text-right">Quitar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {activeTable.columns.map((col, colIdx) => {
                        const overrideKey = `${selectedIndex}:${colIdx}`;
                        const defaultSample = sampleValueForColumn(col.source);
                        const currentSample =
                          overrideKey in sampleOverrides
                            ? sampleOverrides[overrideKey]
                            : defaultSample == null
                              ? ''
                              : String(defaultSample);
                        const previewVal = applyClientTransform(
                          col.source === null || col.source === '' ? null : currentSample,
                          col,
                          transformCtx
                        );
                        const previewStr =
                          previewVal === null || previewVal === undefined
                            ? 'NULL'
                            : String(previewVal);

                        return (
                          <tr
                            key={colIdx}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                          >
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={col.source ?? ''}
                                onChange={(e) =>
                                  updateColumn(colIdx, {
                                    source: e.target.value === '' ? null : e.target.value,
                                  })
                                }
                                placeholder="NULL (generada)"
                                className="w-28 px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={col.target}
                                onChange={(e) =>
                                  updateColumn(colIdx, { target: e.target.value })
                                }
                                className="w-32 px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <select
                                value={col.transform ?? ''}
                                onChange={(e) =>
                                  handleTransformChange(colIdx, e.target.value)
                                }
                                className="w-36 px-2 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                              >
                                <option value="">Sin cambio</option>
                                {TRANSFORMS.map((tr) => (
                                  <option key={tr.id} value={tr.id}>
                                    {tr.id} — {tr.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-2.5 min-w-[160px]">
                              {col.transform === 'default' && (
                                <input
                                  type="text"
                                  value={String(col.map?.value ?? '')}
                                  onChange={(e) =>
                                    updateColumn(colIdx, {
                                      map: { value: e.target.value },
                                    })
                                  }
                                  placeholder="Valor fijo"
                                  className="w-full px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                                />
                              )}
                              {col.transform === 'id_from_map' && (
                                <select
                                  value={String(col.map?.map_name ?? '')}
                                  onChange={(e) =>
                                    updateColumn(colIdx, {
                                      map: { map_name: e.target.value },
                                    })
                                  }
                                  className="w-full px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                                >
                                  <option value="">Elegir mapa...</option>
                                  {config.id_maps.map((m) => (
                                    <option key={m.name} value={m.name}>
                                      {m.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {col.transform === 'enum_map' && (
                                <div className="space-y-1">
                                  <input
                                    type="text"
                                    value={Object.entries(
                                      (col.map?.map as Record<string, unknown> | undefined) ?? {}
                                    )
                                      .map(([k, v]) => `${k}=${String(v)}`)
                                      .join(', ')}
                                    onChange={(e) => {
                                      const parsedMap: Record<string, string> = {};
                                      e.target.value.split(',').forEach((pair) => {
                                        const [k, v] = pair.split('=');
                                        if (k?.trim()) parsedMap[k.trim()] = (v ?? '').trim();
                                      });
                                      updateColumn(colIdx, {
                                        map: {
                                          map: parsedMap,
                                          default: col.map?.default ?? '',
                                        },
                                      });
                                    }}
                                    placeholder="A=admin, U=user"
                                    className="w-full px-2 py-1 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                                  />
                                  <input
                                    type="text"
                                    value={String(col.map?.default ?? '')}
                                    onChange={(e) =>
                                      updateColumn(colIdx, {
                                        map: {
                                          map: col.map?.map ?? {},
                                          default: e.target.value,
                                        },
                                      })
                                    }
                                    placeholder="default"
                                    className="w-full px-2 py-1 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-500 dark:text-slate-400"
                                  />
                                </div>
                              )}
                              {col.transform === 'uuid5' && (
                                <input
                                  type="text"
                                  value={String(col.map?.prefix ?? '')}
                                  onChange={(e) =>
                                    updateColumn(colIdx, {
                                      map: { ...(col.map ?? {}), prefix: e.target.value },
                                    })
                                  }
                                  placeholder="prefijo opcional"
                                  className="w-full px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                                />
                              )}
                              {(!col.transform ||
                                ![
                                  'default',
                                  'id_from_map',
                                  'enum_map',
                                  'uuid5',
                                ].includes(col.transform)) && (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              {col.source ? (
                                <input
                                  type="text"
                                  value={currentSample}
                                  onChange={(e) =>
                                    setSampleOverrides((prev) => ({
                                      ...prev,
                                      [overrideKey]: e.target.value,
                                    }))
                                  }
                                  className="w-28 px-2 py-1.5 font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300"
                                />
                              ) : (
                                <span className="font-mono text-slate-400">NULL</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-blue-700 dark:text-blue-400 max-w-[180px] truncate" title={previewStr}>
                              {previewStr}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => removeColumn(colIdx)}
                                aria-label="Eliminar columna"
                                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
