import type { ColumnMap, InspectedTable, TableMap } from '../types/migration';

export function buildTableMapFromInspected(
  srcTable: InspectedTable,
  dstTable?: InspectedTable | null
): TableMap {
  let columns: ColumnMap[];
  let keys: string[] = [];

  if (dstTable) {
    const dstByLower = new Map(dstTable.columns.map((c) => [c.name.toLowerCase(), c]));
    const common: ColumnMap[] = [];
    srcTable.columns.forEach((sc) => {
      const match = dstByLower.get(sc.name.toLowerCase());
      if (match) {
        common.push({
          source: sc.name,
          target: match.name,
          transform: null,
          map: null,
        });
      }
    });

    // Si los nombres difieren por completo, conserva las columnas origen para que el usuario ajuste el destino
    columns =
      common.length > 0
        ? common
        : srcTable.columns.map((sc) => ({
            source: sc.name,
            target: sc.name,
            transform: null,
            map: null,
          }));

    const dstPks = dstTable.columns.filter((c) => c.primaryKey).map((c) => c.name);
    const srcPks = srcTable.columns.filter((c) => c.primaryKey).map((c) => c.name);
    keys = dstPks.length > 0 ? dstPks : srcPks;
  } else {
    columns = srcTable.columns.map((sc) => ({
      source: sc.name,
      target: sc.name,
      transform: null,
      map: null,
    }));
    keys = srcTable.columns.filter((c) => c.primaryKey).map((c) => c.name);
  }

  return {
    name: dstTable ? dstTable.name : srcTable.name,
    source: srcTable.name,
    destination: dstTable ? dstTable.name : srcTable.name,
    mode: 'merge',
    destinations: null,
    source_query: null,
    where: null,
    watermark_column: null,
    key: keys,
    on_conflict: 'upsert',
    columns,
  };
}

export function buildAutoMappedTables(
  sourceTables: InspectedTable[],
  destTables: InspectedTable[]
): {
  tables: TableMap[];
  matchedCount: number;
  sourceOnlyNames: string[];
  destOnlyNames: string[];
} {
  const dstByLower = new Map(destTables.map((t) => [t.name.toLowerCase(), t]));
  const srcByLower = new Map(sourceTables.map((t) => [t.name.toLowerCase(), t]));

  const tables: TableMap[] = [];
  const sourceOnlyNames: string[] = [];
  let matchedCount = 0;

  sourceTables.forEach((srcTable) => {
    const matchedDst = dstByLower.get(srcTable.name.toLowerCase());
    if (matchedDst) {
      matchedCount += 1;
    } else if (destTables.length > 0) {
      sourceOnlyNames.push(srcTable.name);
    }
    tables.push(buildTableMapFromInspected(srcTable, matchedDst ?? null));
  });

  const destOnlyNames = destTables
    .filter((dt) => !srcByLower.has(dt.name.toLowerCase()))
    .map((dt) => dt.name);

  return {
    tables,
    matchedCount,
    sourceOnlyNames,
    destOnlyNames,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
