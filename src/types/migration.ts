export type Dialect = 'mssql' | 'postgresql' | 'mysql' | 'oracle' | 'sqlite';

export type MigrationMode = 'one_shot' | 'incremental' | 'sync';

export type TableMode = 'merge' | 'split';

export type ConflictStrategy = 'upsert' | 'insert' | 'ignore';

export type IdStrategy = 'uuid5' | 'map' | 'preserve';

export type TransformName =
  | 'lower'
  | 'upper'
  | 'trim'
  | 'int'
  | 'str'
  | 'bool'
  | 'default'
  | 'now'
  | 'mask'
  | 'enum_map'
  | 'uuid5'
  | 'id_from_map';

export interface ConnConfig {
  dialect: Dialect;
  url: string;
}

export interface ColumnMap {
  source: string | null;
  target: string;
  transform?: TransformName | null;
  map?: Record<string, unknown> | null;
}

export interface IdMapConfig {
  name: string;
  source_table: string;
  source_column: string;
  target_table: string;
  target_column: string;
  strategy: 'uuid5' | 'map';
  namespace?: string | null;
}

export interface DestinationConfig {
  name: string;
  where?: string | null;
}

export interface TableMap {
  name: string;
  source: string;
  destination?: string | null;
  destinations?: DestinationConfig[] | null;
  mode: TableMode;
  source_query?: string | null;
  columns: ColumnMap[];
  key: string[];
  on_conflict: ConflictStrategy;
  watermark_column?: string | null;
  where?: string | null;
}

export interface OptionsConfig {
  mode: MigrationMode;
  batch_size: number;
  disable_constraints: boolean;
  validate: boolean;
  id_strategy: IdStrategy;
  uuid5_namespace: string;
}

export interface MigrationConfig {
  version: number;
  source: ConnConfig;
  destination: ConnConfig;
  options: OptionsConfig;
  id_maps: IdMapConfig[];
  tables: TableMap[];
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  scope: string;
  message: string;
}

export interface SimulatedTableReport {
  table: string;
  sourceTable: string;
  mode: TableMode;
  strategy: ConflictStrategy;
  sourceCount: number;
  destCount: number;
  status: 'OK' | 'MISMATCH';
  watermark: string | null;
  sampleRows: Array<{
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  }>;
}

export interface ExecutionTableReport {
  table: string;
  sourceTable: string;
  mode: TableMode;
  strategy: ConflictStrategy;
  rowsLoaded: number;
  durationMs: number;
  watermark: string | null;
}

export interface ExecutionValidationItem {
  table: string;
  sourceCount: number;
  destCount: number;
  status: 'OK' | 'MISMATCH';
}

export interface ExecutionResult {
  ok: boolean;
  runId: string;
  engine: 'sqlite-local' | 'sqlmigrator-cli';
  sessionId: string | null;
  durationMs: number;
  reports: ExecutionTableReport[];
  validation: ExecutionValidationItem[];
  tablePreviews: Record<string, Array<Record<string, unknown>>>;
  logs: string[];
  error?: string;
}

export interface ExecutionHistoryItem {
  id: string;
  timestamp: string;
  engine: 'sqlite-local' | 'sqlmigrator-cli';
  mode: string;
  sourceDialect: string;
  destDialect: string;
  tablesCount: number;
  rowsLoaded: number;
  durationMs: number;
  status: 'OK' | 'MISMATCH' | 'ERROR';
  summary: string;
}

export interface RunnerStatus {
  sqliteSandboxAvailable: boolean;
  pythonVersion: string | null;
  sqlmigratorCliAvailable: boolean;
}

export interface InspectedColumn {
  name: string;
  type: string;
  notNull: boolean;
  primaryKey: boolean;
}

export interface InspectedTable {
  name: string;
  rowCount: number;
  columns: InspectedColumn[];
  sampleRows: Array<Record<string, unknown>>;
}

export interface UploadedDbInfo {
  fileName: string;
  fileType: 'sqlite' | 'sql';
  sizeBytes: number;
  tables: InspectedTable[];
}

export interface UploadedDatabasesState {
  sessionId: string | null;
  source: UploadedDbInfo | null;
  destination: UploadedDbInfo | null;
}

export type AppSection =
  | 'overview'
  | 'connections'
  | 'tables'
  | 'idmaps'
  | 'wizard'
  | 'run'
  | 'validation'
  | 'yaml';
