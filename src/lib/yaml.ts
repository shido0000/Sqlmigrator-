import * as yaml from 'js-yaml';
import type {
  ColumnMap,
  Dialect,
  IdMapConfig,
  MigrationConfig,
  SimulatedTableReport,
  TableMap,
  ValidationIssue,
} from '../types/migration';
import { DEFAULT_UUID5_NAMESPACE, DIALECT_MAP } from './presets';
import { applyClientTransform, isValidUuid, sampleValueForColumn } from './transforms';

const SAFE_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_$]*$/;
const SAFE_MAP_NAME_RE = /^[A-Za-z0-9_]+$/;
const VALID_DIALECTS: Dialect[] = ['mssql', 'postgresql', 'mysql', 'oracle', 'sqlite'];

function cleanForYaml(config: MigrationConfig): Record<string, unknown> {
  const tables = config.tables.map((t) => {
    const out: Record<string, unknown> = {
      name: t.name,
      source: t.source,
      mode: t.mode,
    };
    if (t.mode === 'merge') {
      out.destination = t.destination ?? '';
    } else {
      out.destinations = (t.destinations ?? []).map((d) => {
        const destObj: Record<string, unknown> = { name: d.name };
        if (d.where && d.where.trim()) destObj.where = d.where.trim();
        return destObj;
      });
    }
    if (t.source_query && t.source_query.trim()) out.source_query = t.source_query.trim();
    if (t.where && t.where.trim()) out.where = t.where.trim();
    if (t.watermark_column && t.watermark_column.trim()) {
      out.watermark_column = t.watermark_column.trim();
    }
    out.key = t.key;
    out.on_conflict = t.on_conflict;
    out.columns = t.columns.map((c) => {
      const colObj: Record<string, unknown> = {
        source: c.source === '' ? null : c.source,
        target: c.target,
      };
      if (c.transform) colObj.transform = c.transform;
      if (c.map && Object.keys(c.map).length > 0) colObj.map = c.map;
      return colObj;
    });
    return out;
  });

  const idMaps = config.id_maps.map((m) => {
    const obj: Record<string, unknown> = {
      name: m.name,
      source_table: m.source_table,
      source_column: m.source_column,
      target_table: m.target_table,
      target_column: m.target_column,
      strategy: m.strategy,
    };
    if (m.namespace && m.namespace.trim()) obj.namespace = m.namespace.trim();
    return obj;
  });

  return {
    version: config.version,
    source: {
      dialect: config.source.dialect,
      url: config.source.url,
    },
    destination: {
      dialect: config.destination.dialect,
      url: config.destination.url,
    },
    options: {
      mode: config.options.mode,
      batch_size: config.options.batch_size,
      disable_constraints: config.options.disable_constraints,
      validate: config.options.validate,
      id_strategy: config.options.id_strategy,
      uuid5_namespace: config.options.uuid5_namespace,
    },
    id_maps: idMaps,
    tables,
  };
}

export function exportToYaml(config: MigrationConfig): string {
  return yaml.dump(cleanForYaml(config), {
    noRefs: true,
    lineWidth: 110,
    sortKeys: false,
  });
}

export function importFromYaml(rawYaml: string): {
  config: MigrationConfig | null;
  error: string | null;
} {
  try {
    const parsed = yaml.load(rawYaml);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { config: null, error: 'El documento YAML debe ser un objeto raíz válido.' };
    }
    const obj = parsed as Record<string, unknown>;
    const src = (obj.source ?? {}) as Record<string, unknown>;
    const dst = (obj.destination ?? {}) as Record<string, unknown>;
    const opts = (obj.options ?? {}) as Record<string, unknown>;

    const srcDialect = String(src.dialect ?? 'mssql') as Dialect;
    const dstDialect = String(dst.dialect ?? 'postgresql') as Dialect;
    if (!VALID_DIALECTS.includes(srcDialect)) {
      return { config: null, error: `Dialecto origen no soportado: "${srcDialect}".` };
    }
    if (!VALID_DIALECTS.includes(dstDialect)) {
      return { config: null, error: `Dialecto destino no soportado: "${dstDialect}".` };
    }

    const rawIdMaps = Array.isArray(obj.id_maps) ? obj.id_maps : [];
    const id_maps: IdMapConfig[] = rawIdMaps.map((m) => {
      const item = m as Record<string, unknown>;
      return {
        name: String(item.name ?? ''),
        source_table: String(item.source_table ?? ''),
        source_column: String(item.source_column ?? ''),
        target_table: String(item.target_table ?? ''),
        target_column: String(item.target_column ?? ''),
        strategy: item.strategy === 'map' ? 'map' : 'uuid5',
        namespace: item.namespace ? String(item.namespace) : null,
      };
    });

    const rawTables = Array.isArray(obj.tables) ? obj.tables : [];
    const tables: TableMap[] = rawTables.map((t) => {
      const item = t as Record<string, unknown>;
      const mode = item.mode === 'split' ? 'split' : 'merge';
      const rawCols = Array.isArray(item.columns) ? item.columns : [];
      const columns: ColumnMap[] = rawCols.map((c) => {
        const col = c as Record<string, unknown>;
        return {
          source: col.source === null || col.source === undefined ? null : String(col.source),
          target: String(col.target ?? ''),
          transform: col.transform ? (String(col.transform) as ColumnMap['transform']) : null,
          map:
            col.map && typeof col.map === 'object'
              ? (col.map as Record<string, unknown>)
              : null,
        };
      });

      const rawDests = Array.isArray(item.destinations) ? item.destinations : [];
      return {
        name: String(item.name ?? ''),
        source: String(item.source ?? ''),
        mode,
        destination: item.destination ? String(item.destination) : null,
        destinations:
          mode === 'split'
            ? rawDests.map((d) => {
                const dest = d as Record<string, unknown>;
                return {
                  name: String(dest.name ?? ''),
                  where: dest.where ? String(dest.where) : null,
                };
              })
            : null,
        source_query: item.source_query ? String(item.source_query) : null,
        where: item.where ? String(item.where) : null,
        watermark_column: item.watermark_column ? String(item.watermark_column) : null,
        key: Array.isArray(item.key) ? item.key.map(String) : [],
        on_conflict:
          item.on_conflict === 'insert' || item.on_conflict === 'ignore'
            ? item.on_conflict
            : 'upsert',
        columns,
      };
    });

    const modeVal = opts.mode === 'incremental' || opts.mode === 'sync' ? opts.mode : 'one_shot';
    const strategyVal =
      opts.id_strategy === 'map' || opts.id_strategy === 'preserve' ? opts.id_strategy : 'uuid5';

    return {
      config: {
        version: typeof obj.version === 'number' ? obj.version : 1,
        source: { dialect: srcDialect, url: String(src.url ?? '') },
        destination: { dialect: dstDialect, url: String(dst.url ?? '') },
        options: {
          mode: modeVal,
          batch_size:
            typeof opts.batch_size === 'number' && opts.batch_size > 0 ? opts.batch_size : 5000,
          disable_constraints:
            typeof opts.disable_constraints === 'boolean' ? opts.disable_constraints : true,
          validate: typeof opts.validate === 'boolean' ? opts.validate : true,
          id_strategy: strategyVal,
          uuid5_namespace:
            typeof opts.uuid5_namespace === 'string' && opts.uuid5_namespace.trim()
              ? opts.uuid5_namespace
              : DEFAULT_UUID5_NAMESPACE,
        },
        id_maps,
        tables,
      },
      error: null,
    };
  } catch (err) {
    return {
      config: null,
      error: err instanceof Error ? err.message : 'No se pudo parsear el archivo YAML.',
    };
  }
}

function isSafeIdent(name: string): boolean {
  return name.split('.').every((part) => SAFE_IDENT_RE.test(part));
}

export function validateConfig(config: MigrationConfig): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!config.source.url.trim()) {
    issues.push({
      severity: 'error',
      scope: 'source.url',
      message: 'La URL de conexión de origen no puede estar vacía.',
    });
  }
  if (!config.destination.url.trim()) {
    issues.push({
      severity: 'error',
      scope: 'destination.url',
      message: 'La URL de conexión de destino no puede estar vacía.',
    });
  }

  if (config.options.mode === 'sync') {
    issues.push({
      severity: 'warning',
      scope: 'options.mode',
      message:
        'El modo "sync" (CDC) está reservado para una versión futura; la CLI lanzará NotImplementedError.',
    });
  }
  if (config.options.batch_size <= 0) {
    issues.push({
      severity: 'error',
      scope: 'options.batch_size',
      message: 'batch_size debe ser mayor que 0.',
    });
  }
  if (!isValidUuid(config.options.uuid5_namespace)) {
    issues.push({
      severity: 'error',
      scope: 'options.uuid5_namespace',
      message: 'uuid5_namespace no tiene formato UUID válido.',
    });
  }

  const mapNames = new Set<string>();
  config.id_maps.forEach((m) => {
    if (!m.name.trim()) {
      issues.push({
        severity: 'error',
        scope: 'id_maps',
        message: 'Hay un mapa de ID sin nombre.',
      });
      return;
    }
    if (!SAFE_MAP_NAME_RE.test(m.name)) {
      issues.push({
        severity: 'error',
        scope: `id_maps.${m.name}`,
        message: 'El nombre del mapa solo admite letras, números y guiones bajos (_).',
      });
    }
    if (mapNames.has(m.name)) {
      issues.push({
        severity: 'error',
        scope: `id_maps.${m.name}`,
        message: `Nombre de mapa duplicado: "${m.name}".`,
      });
    }
    mapNames.add(m.name);
    if (m.namespace && !isValidUuid(m.namespace)) {
      issues.push({
        severity: 'error',
        scope: `id_maps.${m.name}`,
        message: 'El namespace personalizado no es un UUID válido.',
      });
    }
  });

  if (config.tables.length === 0) {
    issues.push({
      severity: 'error',
      scope: 'tables',
      message: 'Debes configurar al menos una tabla para migrar.',
    });
  }

  config.tables.forEach((t) => {
    const scope = t.name || '(sin nombre)';
    if (!t.name.trim()) {
      issues.push({
        severity: 'error',
        scope: 'tables',
        message: 'Hay una tarea de tabla sin identificador "name".',
      });
    }
    if (!t.source.trim() || !isSafeIdent(t.source.trim())) {
      issues.push({
        severity: 'error',
        scope,
        message: `Tabla origen inválida o vacía: "${t.source}".`,
      });
    }
    if (t.mode === 'merge') {
      if (!t.destination?.trim()) {
        issues.push({
          severity: 'error',
          scope,
          message: `La tabla "${scope}" está en modo merge y requiere el campo "destination".`,
        });
      } else if (!isSafeIdent(t.destination.trim())) {
        issues.push({
          severity: 'error',
          scope,
          message: `Tabla destino inválida: "${t.destination}".`,
        });
      }
    } else {
      const dests = t.destinations ?? [];
      if (dests.length === 0) {
        issues.push({
          severity: 'error',
          scope,
          message: `La tabla "${scope}" está en modo split y requiere al menos un destino.`,
        });
      }
      dests.forEach((d, idx) => {
        if (!d.name.trim() || !isSafeIdent(d.name.trim())) {
          issues.push({
            severity: 'error',
            scope: `${scope}.destinations[${idx}]`,
            message: `Nombre de tabla destino inválido: "${d.name}".`,
          });
        }
        if (!d.where?.trim()) {
          issues.push({
            severity: 'warning',
            scope: `${scope}.destinations[${idx}]`,
            message: `El destino "${d.name}" no tiene condición "where" (copiará todas las filas).`,
          });
        }
      });
    }

    if (t.columns.length === 0) {
      issues.push({
        severity: 'error',
        scope,
        message: `La tabla "${scope}" no tiene columnas mapeadas.`,
      });
    }

    const targets = new Set<string>();
    t.columns.forEach((c) => {
      if (!c.target.trim() || !isSafeIdent(c.target.trim())) {
        issues.push({
          severity: 'error',
          scope: `${scope}.${c.target || 'columna'}`,
          message: `Nombre de columna destino inválido: "${c.target}".`,
        });
      }
      targets.add(c.target);

      if (c.transform === 'id_from_map') {
        const ref = typeof c.map?.map_name === 'string' ? c.map.map_name : '';
        if (!ref) {
          issues.push({
            severity: 'error',
            scope: `${scope}.${c.target}`,
            message: 'La transformación id_from_map requiere el parámetro map_name.',
          });
        } else if (!mapNames.has(ref)) {
          issues.push({
            severity: 'error',
            scope: `${scope}.${c.target}`,
            message: `La columna "${c.target}" referencia el id_map "${ref}", que no existe en id_maps.`,
          });
        }
      }
    });

    t.key.forEach((k) => {
      if (!targets.has(k)) {
        issues.push({
          severity: 'warning',
          scope,
          message: `La clave "${k}" no aparece entre las columnas destino mapeadas.`,
        });
      }
    });

    if (t.on_conflict !== 'insert' && t.key.length === 0) {
      issues.push({
        severity: 'warning',
        scope,
        message: `Sin columna "key", "${t.on_conflict}" se ejecutará como INSERT plano.`,
      });
    }

    if (config.options.mode === 'incremental' && !t.watermark_column?.trim()) {
      issues.push({
        severity: 'warning',
        scope,
        message: 'Modo incremental activo, pero esta tabla no define watermark_column.',
      });
    }
  });

  return issues;
}

export function generateCliCommands(config: MigrationConfig) {
  const extras = Array.from(
    new Set(
      [DIALECT_MAP[config.source.dialect].extra, DIALECT_MAP[config.destination.dialect].extra].filter(
        Boolean
      )
    )
  );
  const installCmd =
    extras.length > 0 ? `pip install -e ".[${extras.join(',')}]"` : 'pip install -e .';

  return {
    install: installCmd,
    discover: `sqlmigrator discover --source "${config.source.url}" --destination "${config.destination.url}" -o migration.yaml`,
    validate: 'sqlmigrator validate -c migration.yaml',
    run: 'sqlmigrator run -c migration.yaml',
    explain: 'sqlmigrator explain',
    wizard: 'sqlmigrator wizard',
  };
}

export function simulateMigration(config: MigrationConfig): SimulatedTableReport[] {
  const lookupCache = new Map<string, string>();
  const ctx = {
    defaultNamespace: config.options.uuid5_namespace,
    idMaps: config.id_maps,
    lookupCache,
  };

  const reports: SimulatedTableReport[] = [];

  config.tables.forEach((table) => {
    const destTargets =
      table.mode === 'split'
        ? (table.destinations ?? []).map((d) => d.name).filter(Boolean)
        : table.destination
          ? [table.destination]
          : [];

    const totalBase = table.mode === 'split' ? Math.max(destTargets.length * 420, 420) : 1240;

    destTargets.forEach((destName, destIdx) => {
      const sampleCount =
        table.mode === 'split'
          ? Math.round(totalBase / destTargets.length) + (destIdx === 0 ? 18 : -18)
          : totalBase;

      const sampleRows = [0, 1, 2].map((rowOffset) => {
        const before: Record<string, unknown> = {};
        const after: Record<string, unknown> = {};
        table.columns.forEach((col) => {
          const baseSample = sampleValueForColumn(col.source);
          let val = baseSample;
          if (typeof baseSample === 'number') {
            val = Number.isInteger(baseSample)
              ? baseSample + rowOffset + destIdx * 10
              : Number((baseSample + rowOffset * 35.25).toFixed(2));
          } else if (col.source && col.source.toLowerCase().includes('email')) {
            val = ['  ANA.LOPEZ@EMPRESA.COM ', '  CARLOS.RUIZ@EMPRESA.COM ', '  SOFIA.GIL@EMPRESA.COM '][
              rowOffset
            ];
          } else if (col.source && col.source.toLowerCase().includes('rol')) {
            val = ['A', 'U', 'S'][rowOffset];
          }
          if (col.source) before[col.source] = val;
          after[col.target] = applyClientTransform(val, col, ctx);
        });
        return { before, after };
      });

      const isMismatch =
        config.options.mode === 'incremental' && Boolean(table.watermark_column) && false;

      reports.push({
        table: destName,
        sourceTable: table.source,
        mode: table.mode,
        strategy: table.on_conflict,
        sourceCount: sampleCount,
        destCount: isMismatch ? sampleCount - 1 : sampleCount,
        status: isMismatch ? 'MISMATCH' : 'OK',
        watermark:
          config.options.mode === 'incremental' && table.watermark_column
            ? '2026-12-23T10:15:00'
            : null,
        sampleRows,
      });
    });
  });

  return reports;
}

export function extractSqlAliases(sql: string): string[] {
  const match = sql.match(/select\s+([\s\S]+?)\s+from\s+/i);
  if (!match) return [];
  const selectBody = match[1];
  return selectBody
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((expr) => {
      const asMatch = expr.match(/\bas\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/i);
      if (asMatch) return asMatch[1];
      const dotParts = expr.split('.');
      return dotParts[dotParts.length - 1].replace(/[^A-Za-z0-9_]/g, '');
    })
    .filter(Boolean);
}
