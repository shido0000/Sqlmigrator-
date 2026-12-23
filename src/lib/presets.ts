import type { Dialect, MigrationConfig, TransformName } from '../types/migration';

export const DEFAULT_UUID5_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

export interface DialectInfo {
  id: Dialect;
  label: string;
  shortLabel: string;
  extra: string;
  driver: string;
  defaultPort: string;
  sampleUrl: string;
  constraintsNote: string;
  upsertNote: string;
}

export const DIALECTS: DialectInfo[] = [
  {
    id: 'mssql',
    label: 'SQL Server',
    shortLabel: 'MSSQL',
    extra: 'mssql',
    driver: 'pyodbc',
    defaultPort: '1433',
    sampleUrl:
      'mssql+pyodbc://sa:TuPassword@localhost:1433/LegacyDB?driver=ODBC+Driver+18+for+SQL+Server&TrustServerCertificate=yes',
    constraintsNote: 'EXEC sp_MSforeachtable NOCHECK / WITH CHECK',
    upsertNote: 'Tabla temporal #tmp_* + MERGE INTO',
  },
  {
    id: 'postgresql',
    label: 'PostgreSQL',
    shortLabel: 'PG',
    extra: 'postgresql',
    driver: 'psycopg[binary]',
    defaultPort: '5432',
    sampleUrl: 'postgresql+psycopg://app:secret@localhost:5432/modern_db',
    constraintsNote: 'SET session_replication_role = replica / DEFAULT',
    upsertNote: 'INSERT ... ON CONFLICT DO UPDATE',
  },
  {
    id: 'mysql',
    label: 'MySQL',
    shortLabel: 'MySQL',
    extra: 'mysql',
    driver: 'pymysql',
    defaultPort: '3306',
    sampleUrl: 'mysql+pymysql://root:secret@localhost:3306/app_db',
    constraintsNote: 'SET FOREIGN_KEY_CHECKS = 0 / 1',
    upsertNote: 'INSERT ... ON DUPLICATE KEY UPDATE',
  },
  {
    id: 'oracle',
    label: 'Oracle Database',
    shortLabel: 'Oracle',
    extra: 'oracle',
    driver: 'oracledb',
    defaultPort: '1521',
    sampleUrl: 'oracle+oracledb://system:secret@localhost:1521/?service_name=ORCL',
    constraintsNote: 'Gestión manual de constraints en destino',
    upsertNote: 'MERGE INTO ... USING dual',
  },
  {
    id: 'sqlite',
    label: 'SQLite',
    shortLabel: 'SQLite',
    extra: '',
    driver: 'sqlite3 (incluido)',
    defaultPort: '',
    sampleUrl: 'sqlite:///migracion_local.db',
    constraintsNote: 'PRAGMA foreign_keys = OFF / ON',
    upsertNote: 'INSERT ... ON CONFLICT DO UPDATE',
  },
];

export const DIALECT_MAP: Record<Dialect, DialectInfo> = DIALECTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<Dialect, DialectInfo>
);

export interface TransformInfo {
  id: TransformName;
  label: string;
  description: string;
  example: string;
  requiresParams: boolean;
}

export const TRANSFORMS: TransformInfo[] = [
  {
    id: 'lower',
    label: 'Minúsculas',
    description: 'Convierte texto a minúsculas.',
    example: 'ANA@EX.COM → ana@ex.com',
    requiresParams: false,
  },
  {
    id: 'upper',
    label: 'Mayúsculas',
    description: 'Convierte texto a mayúsculas.',
    example: 'es → ES',
    requiresParams: false,
  },
  {
    id: 'trim',
    label: 'Limpiar espacios',
    description: 'Elimina espacios al inicio y al final.',
    example: '"  Ana  " → "Ana"',
    requiresParams: false,
  },
  {
    id: 'int',
    label: 'Entero',
    description: 'Convierte el valor a número entero.',
    example: '"42" → 42',
    requiresParams: false,
  },
  {
    id: 'str',
    label: 'Texto',
    description: 'Convierte el valor a cadena de texto.',
    example: '105 → "105"',
    requiresParams: false,
  },
  {
    id: 'bool',
    label: 'Booleano',
    description: 'Interpreta 1/true/yes/y/t/si como verdadero.',
    example: '"1" → true',
    requiresParams: false,
  },
  {
    id: 'default',
    label: 'Valor por defecto',
    description: 'Asigna un valor fijo si el origen es nulo.',
    example: 'NULL → "ES"',
    requiresParams: true,
  },
  {
    id: 'now',
    label: 'Fecha UTC actual',
    description: 'Sella la fecha y hora UTC del proceso.',
    example: 'NULL → 2026-12-23T11:42:00Z',
    requiresParams: false,
  },
  {
    id: 'mask',
    label: 'Enmascarar',
    description: 'Conserva primeros 2 y últimos 2 caracteres.',
    example: '600123456 → 60*****56',
    requiresParams: false,
  },
  {
    id: 'enum_map',
    label: 'Mapeo de catálogo',
    description: 'Traduce códigos según una tabla de equivalencias.',
    example: '"A" → "admin"',
    requiresParams: true,
  },
  {
    id: 'uuid5',
    label: 'UUIDv5 determinista',
    description: 'Genera un UUIDv5 reproducible por prefijo y valor.',
    example: '42 → 7a9f...-5...',
    requiresParams: false,
  },
  {
    id: 'id_from_map',
    label: 'ID desde mapa (FK)',
    description: 'Resuelve y persiste IDs en id_map_<nombre>.',
    example: '1 → UUID de users_id',
    requiresParams: true,
  },
];

export interface PresetItem {
  id: string;
  title: string;
  routeLabel: string;
  summary: string;
  config: MigrationConfig;
}

export const PRESETS: PresetItem[] = [
  {
    id: 'mssql_to_postgres',
    title: 'SQL Server → PostgreSQL',
    routeLabel: 'Migración completa · one_shot',
    summary:
      'Incluye renombre de tabla, mapa de IDs (int→UUIDv5), enum_map, mask, default, now, merge con JOIN y split de pedidos.',
    config: {
      version: 1,
      source: {
        dialect: 'mssql',
        url: 'mssql+pyodbc://sa:TuPasswordSegura@localhost:1433/LegacyDB?driver=ODBC+Driver+18+for+SQL+Server&TrustServerCertificate=yes',
      },
      destination: {
        dialect: 'postgresql',
        url: 'postgresql+psycopg://app:secret@localhost:5432/modern_db',
      },
      options: {
        mode: 'one_shot',
        batch_size: 5000,
        disable_constraints: true,
        validate: true,
        id_strategy: 'uuid5',
        uuid5_namespace: DEFAULT_UUID5_NAMESPACE,
      },
      id_maps: [
        {
          name: 'users_id',
          source_table: 'dbo.Usuarios',
          source_column: 'Id',
          target_table: 'app_users',
          target_column: 'id',
          strategy: 'uuid5',
          namespace: null,
        },
      ],
      tables: [
        {
          name: 'usuarios',
          source: 'dbo.Usuarios',
          destination: 'app_users',
          mode: 'merge',
          key: ['id'],
          on_conflict: 'upsert',
          where: 'Eliminado = 0',
          source_query: null,
          watermark_column: null,
          columns: [
            {
              source: 'Id',
              target: 'id',
              transform: 'id_from_map',
              map: { map_name: 'users_id' },
            },
            { source: 'Email', target: 'email', transform: 'lower', map: null },
            { source: 'Nombre', target: 'full_name', transform: 'trim', map: null },
            { source: 'Telefono', target: 'phone_masked', transform: 'mask', map: null },
            {
              source: 'Rol',
              target: 'role',
              transform: 'enum_map',
              map: {
                map: { A: 'admin', U: 'user', S: 'support' },
                default: 'viewer',
              },
            },
            { source: 'Activo', target: 'is_active', transform: 'bool', map: null },
            {
              source: null,
              target: 'country_code',
              transform: 'default',
              map: { value: 'ES' },
            },
            { source: null, target: 'migrated_at', transform: 'now', map: null },
          ],
        },
        {
          name: 'pedidos_resumen',
          source: 'dbo.Pedidos',
          destination: 'app_order_summaries',
          mode: 'merge',
          key: ['order_id'],
          on_conflict: 'upsert',
          where: null,
          watermark_column: null,
          source_query:
            'SELECT\n    p.Id        AS order_id,\n    p.UsuarioId AS user_id,\n    c.Nombre    AS customer_name,\n    c.Email     AS customer_email,\n    p.Total     AS total_amount,\n    p.CreadoEn  AS created_at\nFROM dbo.Pedidos p\nINNER JOIN dbo.Clientes c ON c.Id = p.ClienteId\nWHERE p.Eliminado = 0',
          columns: [
            { source: 'order_id', target: 'order_id', transform: null, map: null },
            {
              source: 'user_id',
              target: 'user_id',
              transform: 'id_from_map',
              map: { map_name: 'users_id' },
            },
            { source: 'customer_name', target: 'customer_name', transform: 'trim', map: null },
            { source: 'customer_email', target: 'customer_email', transform: 'lower', map: null },
            { source: 'total_amount', target: 'total_amount', transform: null, map: null },
            { source: 'created_at', target: 'created_at', transform: null, map: null },
          ],
        },
        {
          name: 'pedidos_split',
          source: 'dbo.Pedidos',
          mode: 'split',
          destination: null,
          destinations: [
            { name: 'app_orders_active', where: 'Status IN (1, 2)' },
            { name: 'app_orders_history', where: 'Status = 3' },
          ],
          key: ['id'],
          on_conflict: 'upsert',
          where: null,
          source_query: null,
          watermark_column: null,
          columns: [
            { source: 'Id', target: 'id', transform: null, map: null },
            {
              source: 'UsuarioId',
              target: 'user_id',
              transform: 'id_from_map',
              map: { map_name: 'users_id' },
            },
            { source: 'Total', target: 'total_amount', transform: null, map: null },
            { source: 'Status', target: 'status_code', transform: null, map: null },
            { source: 'CreadoEn', target: 'created_at', transform: null, map: null },
          ],
        },
      ],
    },
  },
  {
    id: 'split_orders',
    title: 'Split de pedidos',
    routeLabel: 'SQLite → SQLite · split puro',
    summary:
      'Ejemplo mínimo que divide una sola tabla de pedidos en dos tablas destino (abiertos y cerrados) con upsert idempotente.',
    config: {
      version: 1,
      source: { dialect: 'sqlite', url: 'sqlite:///origen_orders.db' },
      destination: { dialect: 'sqlite', url: 'sqlite:///destino_orders.db' },
      options: {
        mode: 'one_shot',
        batch_size: 5000,
        disable_constraints: true,
        validate: true,
        id_strategy: 'uuid5',
        uuid5_namespace: DEFAULT_UUID5_NAMESPACE,
      },
      id_maps: [],
      tables: [
        {
          name: 'pedidos_por_estado',
          source: 'orders',
          mode: 'split',
          destination: null,
          destinations: [
            { name: 'orders_open', where: "status IN ('pending', 'processing')" },
            { name: 'orders_closed', where: "status IN ('completed', 'cancelled')" },
          ],
          key: ['id'],
          on_conflict: 'upsert',
          where: null,
          source_query: null,
          watermark_column: null,
          columns: [
            { source: 'id', target: 'id', transform: null, map: null },
            { source: 'customer_id', target: 'customer_id', transform: null, map: null },
            { source: 'total', target: 'total', transform: null, map: null },
            { source: 'status', target: 'status', transform: null, map: null },
          ],
        },
      ],
    },
  },
  {
    id: 'incremental_users',
    title: 'Usuarios incremental',
    routeLabel: 'MSSQL → PG · watermark',
    summary:
      'Sincronización periódica controlada por la columna UpdatedAt, procesando solo registros nuevos o modificados.',
    config: {
      version: 1,
      source: {
        dialect: 'mssql',
        url: 'mssql+pyodbc://sa:TuPasswordSegura@localhost:1433/LegacyDB?driver=ODBC+Driver+18+for+SQL+Server&TrustServerCertificate=yes',
      },
      destination: {
        dialect: 'postgresql',
        url: 'postgresql+psycopg://app:secret@localhost:5432/modern_db',
      },
      options: {
        mode: 'incremental',
        batch_size: 2000,
        disable_constraints: true,
        validate: false,
        id_strategy: 'uuid5',
        uuid5_namespace: DEFAULT_UUID5_NAMESPACE,
      },
      id_maps: [
        {
          name: 'users_id',
          source_table: 'dbo.Usuarios',
          source_column: 'Id',
          target_table: 'app_users',
          target_column: 'id',
          strategy: 'uuid5',
          namespace: null,
        },
      ],
      tables: [
        {
          name: 'usuarios_incremental',
          source: 'dbo.Usuarios',
          destination: 'app_users',
          mode: 'merge',
          key: ['id'],
          on_conflict: 'upsert',
          watermark_column: 'UpdatedAt',
          where: null,
          source_query: null,
          columns: [
            {
              source: 'Id',
              target: 'id',
              transform: 'id_from_map',
              map: { map_name: 'users_id' },
            },
            { source: 'Email', target: 'email', transform: 'lower', map: null },
            { source: 'Nombre', target: 'full_name', transform: 'trim', map: null },
            { source: 'UpdatedAt', target: 'updated_at', transform: null, map: null },
          ],
        },
      ],
    },
  },
];

export const DEFAULT_CONFIG: MigrationConfig = structuredClone(PRESETS[0].config);
