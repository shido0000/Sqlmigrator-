import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import express, { type Request, type Response } from 'express';
import * as yaml from 'js-yaml';
import { createServer as createViteServer } from 'vite';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const SANDBOX_ROOT = path.resolve(os.tmpdir(), 'sqlmigrator-studio-sandboxes');
const RUNNER_SCRIPT = path.resolve(__dirname, 'scripts', 'sqlite_runner.py');
const INSPECT_SCRIPT = path.resolve(__dirname, 'scripts', 'inspect_db.py');
const SAFE_SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_DIALECTS = new Set(['mssql', 'postgresql', 'mysql', 'oracle', 'sqlite']);
const VALID_MODES = new Set(['one_shot', 'incremental', 'sync']);
const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'utf8');
const MAX_SQLITE_BYTES = 24 * 1024 * 1024;
const MAX_SQL_BYTES = 8 * 1024 * 1024;

interface RunHistoryItem {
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

const executionHistory: RunHistoryItem[] = [];

function maskConnectionUrl(rawUrl: string): string {
  return rawUrl.replace(/(:\/\/[^:@/]+):([^@/]+)@/, '$1:****@');
}

function resolveConfinedPath(baseDir: string, segment: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, segment);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Ruta fuera del directorio temporal permitido.');
  }
  return resolvedTarget;
}

function pushHistory(item: RunHistoryItem) {
  executionHistory.unshift(item);
  if (executionHistory.length > 20) {
    executionHistory.length = 20;
  }
}

function validateRequestConfig(raw: unknown): { ok: true; data: Record<string, any> } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Configuración de migración inválida.' };
  }
  const cfg = raw as Record<string, any>;
  if (!cfg.source || !VALID_DIALECTS.has(String(cfg.source.dialect))) {
    return { ok: false, error: 'Dialecto origen no soportado.' };
  }
  if (!cfg.destination || !VALID_DIALECTS.has(String(cfg.destination.dialect))) {
    return { ok: false, error: 'Dialecto destino no soportado.' };
  }
  const mode = String(cfg.options?.mode ?? 'one_shot');
  if (!VALID_MODES.has(mode)) {
    return { ok: false, error: `Modo no soportado: "${mode}".` };
  }
  if (mode === 'sync') {
    return {
      ok: false,
      error: 'El modo "sync" (CDC) está reservado para una versión futura y aún no está implementado.',
    };
  }
  if (!Array.isArray(cfg.tables) || cfg.tables.length === 0) {
    return { ok: false, error: 'Debes configurar al menos una tabla antes de ejecutar.' };
  }
  return { ok: true, data: cfg };
}

async function detectCommand(cmd: string, args: string[]): Promise<{ available: boolean; version?: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      shell: false,
      timeout: 5000,
    });
    const text = (stdout || stderr || '').trim().split('\n')[0];
    return { available: true, version: text };
  } catch {
    return { available: false };
  }
}

async function startServer() {
  fs.mkdirSync(SANDBOX_ROOT, { recursive: true });

  const app = express();
  app.use(express.json({ limit: '35mb' }));

  async function runInspector(payload: Record<string, unknown>) {
    const raw = await new Promise<string>((resolve, reject) => {
      const child = execFile(
        'python3',
        [INSPECT_SCRIPT],
        { shell: false, timeout: 30_000, maxBuffer: 8 * 1024 * 1024 },
        (error, stdout, stderr) => {
          if (error) {
            if (stdout) {
              resolve(stdout);
              return;
            }
            reject(new Error(stderr?.trim() || error.message));
            return;
          }
          resolve(stdout);
        }
      );
      child.stdin?.write(JSON.stringify(payload));
      child.stdin?.end();
    });
    return JSON.parse(raw);
  }

  app.get('/api/runner/status', async (_req: Request, res: Response) => {
    const [pythonStatus, cliStatus] = await Promise.all([
      detectCommand('python3', ['--version']),
      detectCommand('sqlmigrator', ['--help']),
    ]);

    res.json({
      sqliteSandboxAvailable: pythonStatus.available && fs.existsSync(RUNNER_SCRIPT),
      pythonVersion: pythonStatus.version ?? null,
      sqlmigratorCliAvailable: cliStatus.available,
    });
  });

  app.post('/api/databases/upload', async (req: Request, res: Response) => {
    const role = req.body?.role === 'destination' ? 'destination' : req.body?.role === 'source' ? 'source' : null;
    const rawFileName = typeof req.body?.fileName === 'string' ? path.basename(req.body.fileName.trim()) : '';
    const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
    const rawSessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';

    if (!role) {
      res.status(400).json({ ok: false, error: 'El rol debe ser "source" o "destination".' });
      return;
    }
    if (!rawFileName || !contentBase64) {
      res.status(400).json({ ok: false, error: 'Debes seleccionar un archivo válido.' });
      return;
    }

    const ext = path.extname(rawFileName).toLowerCase();
    const isSqliteExt = ext === '.db' || ext === '.sqlite' || ext === '.sqlite3';
    const isSqlExt = ext === '.sql';
    if (!isSqliteExt && !isSqlExt) {
      res.status(400).json({
        ok: false,
        error: 'Formato no soportado. Sube un archivo SQLite (.db, .sqlite, .sqlite3) o un script (.sql).',
      });
      return;
    }

    const sessionId = SAFE_SESSION_ID_RE.test(rawSessionId) ? rawSessionId : crypto.randomUUID();
    let runDir: string;
    try {
      runDir = resolveConfinedPath(SANDBOX_ROOT, sessionId);
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
      return;
    }

    const targetDbName = role === 'source' ? 'source.db' : 'destination.db';
    const targetDbPath = resolveConfinedPath(runDir, targetDbName);

    try {
      await fs.promises.mkdir(runDir, { recursive: true });
      const buffer = Buffer.from(contentBase64, 'base64');

      if (isSqliteExt) {
        if (buffer.length < 100 || buffer.length > MAX_SQLITE_BYTES) {
          res.status(400).json({
            ok: false,
            error: 'El archivo SQLite está vacío o supera el límite de 24 MB.',
          });
          return;
        }
        if (!buffer.subarray(0, SQLITE_MAGIC.length).equals(SQLITE_MAGIC)) {
          res.status(400).json({
            ok: false,
            error: 'El archivo no tiene una cabecera SQLite 3 válida.',
          });
          return;
        }
        await fs.promises.writeFile(targetDbPath, buffer);
        const inspected = await runInspector({ action: 'inspect', dbPath: targetDbPath });
        if (!inspected.ok) {
          await fs.promises.rm(targetDbPath, { force: true }).catch(() => {});
          res.status(400).json({ ok: false, error: inspected.error || 'No se pudo leer la base SQLite.' });
          return;
        }
        res.json({
          ok: true,
          sessionId,
          role,
          fileName: rawFileName,
          fileType: 'sqlite',
          sizeBytes: buffer.length,
          schema: inspected.schema,
        });
        return;
      }

      // Archivo .sql
      if (buffer.length === 0 || buffer.length > MAX_SQL_BYTES) {
        res.status(400).json({
          ok: false,
          error: 'El script .sql está vacío o supera el límite de 8 MB.',
        });
        return;
      }
      const sqlText = buffer.toString('utf-8');
      const imported = await runInspector({
        action: 'import_sql',
        dbPath: targetDbPath,
        sqlText,
      });
      if (!imported.ok) {
        await fs.promises.rm(targetDbPath, { force: true }).catch(() => {});
        res.status(400).json({ ok: false, error: imported.error || 'Error al importar el script SQL.' });
        return;
      }
      const tablesCount = imported.schema?.tables?.length ?? 0;
      if (tablesCount === 0) {
        await fs.promises.rm(targetDbPath, { force: true }).catch(() => {});
        res.status(400).json({
          ok: false,
          error: 'No se detectaron sentencias CREATE TABLE válidas en el archivo .sql.',
        });
        return;
      }
      res.json({
        ok: true,
        sessionId,
        role,
        fileName: rawFileName,
        fileType: 'sql',
        sizeBytes: buffer.length,
        importSummary: imported.importSummary,
        schema: imported.schema,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Error al procesar la base de datos subida.',
      });
    }
  });

  app.get('/api/databases/schema', async (req: Request, res: Response) => {
    const rawSessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : '';
    if (!SAFE_SESSION_ID_RE.test(rawSessionId)) {
      res.status(400).json({ ok: false, error: 'sessionId inválido.' });
      return;
    }
    try {
      const runDir = resolveConfinedPath(SANDBOX_ROOT, rawSessionId);
      const srcPath = resolveConfinedPath(runDir, 'source.db');
      const dstPath = resolveConfinedPath(runDir, 'destination.db');
      const [srcRes, dstRes] = await Promise.all([
        runInspector({ action: 'inspect', dbPath: srcPath }),
        runInspector({ action: 'inspect', dbPath: dstPath }),
      ]);
      res.json({
        ok: true,
        sessionId: rawSessionId,
        source: srcRes.schema ?? { exists: false, tables: [] },
        destination: dstRes.schema ?? { exists: false, tables: [] },
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'No se pudo inspeccionar la sesión.',
      });
    }
  });

  app.delete('/api/databases/upload', async (req: Request, res: Response) => {
    const rawSessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : '';
    const role = req.query.role === 'destination' ? 'destination' : req.query.role === 'source' ? 'source' : null;
    if (!SAFE_SESSION_ID_RE.test(rawSessionId) || !role) {
      res.status(400).json({ ok: false, error: 'Parámetros inválidos.' });
      return;
    }
    try {
      const runDir = resolveConfinedPath(SANDBOX_ROOT, rawSessionId);
      const dbPath = resolveConfinedPath(runDir, role === 'source' ? 'source.db' : 'destination.db');
      await fs.promises.rm(dbPath, { force: true });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'No se pudo eliminar la base de datos.',
      });
    }
  });

  app.get('/api/databases/download', async (req: Request, res: Response) => {
    const rawSessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : '';
    const role = req.query.role === 'source' ? 'source' : 'destination';
    if (!SAFE_SESSION_ID_RE.test(rawSessionId)) {
      res.status(400).json({ ok: false, error: 'sessionId inválido.' });
      return;
    }
    try {
      const runDir = resolveConfinedPath(SANDBOX_ROOT, rawSessionId);
      const fileName = role === 'source' ? 'source.db' : 'destination.db';
      const dbPath = resolveConfinedPath(runDir, fileName);
      if (!fs.existsSync(dbPath)) {
        res.status(404).json({ ok: false, error: 'No existe una base de datos generada en esta sesión.' });
        return;
      }
      res.download(dbPath, `migrated_${fileName}`);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Error al descargar la base de datos.',
      });
    }
  });

  app.get('/api/migrations/history', (_req: Request, res: Response) => {
    res.json({ history: executionHistory });
  });

  app.post('/api/migrations/execute', async (req: Request, res: Response) => {
    const validated = validateRequestConfig(req.body?.config);
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    const config = validated.data;
    const requestedEngine = req.body?.engine === 'sqlmigrator-cli' ? 'sqlmigrator-cli' : 'sqlite-local';
    const appendNewRows = Boolean(req.body?.appendNewRows);
    const rawSessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const resetSandbox = Boolean(req.body?.resetSandbox);

    const runId = crypto.randomUUID();
    const startTs = Date.now();
    const srcDialect = String(config.source.dialect);
    const dstDialect = String(config.destination.dialect);
    const mode = String(config.options?.mode ?? 'one_shot');

    if (requestedEngine === 'sqlmigrator-cli') {
      const cliCheck = await detectCommand('sqlmigrator', ['--help']);
      if (!cliCheck.available) {
        res.status(409).json({
          ok: false,
          error:
            'El CLI Python "sqlmigrator" no está instalado en este servidor. Usa el motor SQLite integrado para ejecutar ahora mismo o instala el paquete en tu servidor.',
        });
        return;
      }

      const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'sqlmigrator-cli-'));
      const tmpYaml = path.join(tmpDir, 'migration.yaml');
      try {
        const yamlPayload = yaml.dump(config, { noRefs: true, sortKeys: false, lineWidth: 110 });
        await fs.promises.writeFile(tmpYaml, yamlPayload, { encoding: 'utf-8', mode: 0o600 });

        const { stdout, stderr } = await execFileAsync('sqlmigrator', ['run', '-c', tmpYaml], {
          shell: false,
          timeout: 120_000,
          maxBuffer: 4 * 1024 * 1024,
        });

        const durationMs = Date.now() - startTs;
        const safeLogs = [
          `Ejecución directa con CLI sqlmigrator (${maskConnectionUrl(String(config.source.url))} → ${maskConnectionUrl(String(config.destination.url))}).`,
          ...(stdout ? stdout.trim().split('\n') : []),
          ...(stderr ? stderr.trim().split('\n') : []),
        ];

        pushHistory({
          id: runId,
          timestamp: new Date().toISOString(),
          engine: 'sqlmigrator-cli',
          mode,
          sourceDialect: srcDialect,
          destDialect: dstDialect,
          tablesCount: config.tables.length,
          rowsLoaded: 0,
          durationMs,
          status: 'OK',
          summary: 'Ejecutado con CLI Python en servidor.',
        });

        res.json({
          ok: true,
          runId,
          engine: 'sqlmigrator-cli',
          sessionId: null,
          durationMs,
          reports: [],
          validation: [],
          tablePreviews: {},
          logs: safeLogs,
        });
      } catch (err: any) {
        const durationMs = Date.now() - startTs;
        const stderrText = typeof err?.stderr === 'string' ? err.stderr.trim() : '';
        const errMessage = stderrText || (err instanceof Error ? err.message : 'Error al ejecutar sqlmigrator.');

        pushHistory({
          id: runId,
          timestamp: new Date().toISOString(),
          engine: 'sqlmigrator-cli',
          mode,
          sourceDialect: srcDialect,
          destDialect: dstDialect,
          tablesCount: config.tables.length,
          rowsLoaded: 0,
          durationMs,
          status: 'ERROR',
          summary: errMessage.slice(0, 120),
        });

        res.status(500).json({ ok: false, error: errMessage });
      } finally {
        await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
      return;
    }

    // Motor SQLite real en sandbox confinado por sesión
    const sessionId = SAFE_SESSION_ID_RE.test(rawSessionId) ? rawSessionId : crypto.randomUUID();
    let runDir: string;
    try {
      runDir = resolveConfinedPath(SANDBOX_ROOT, sessionId);
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
      return;
    }

    try {
      if (resetSandbox) {
        await fs.promises.rm(runDir, { recursive: true, force: true });
      }
      await fs.promises.mkdir(runDir, { recursive: true });

      const resultRaw = await new Promise<string>((resolve, reject) => {
        const child = execFile(
          'python3',
          [RUNNER_SCRIPT],
          {
            shell: false,
            timeout: 60_000,
            maxBuffer: 8 * 1024 * 1024,
          },
          (error, stdout, stderr) => {
            if (error) {
              if (stdout) {
                resolve(stdout);
                return;
              }
              reject(new Error(stderr?.trim() || error.message));
              return;
            }
            resolve(stdout);
          }
        );

        child.stdin?.write(
          JSON.stringify({
            config,
            runDir,
            appendNewRows,
          })
        );
        child.stdin?.end();
      });

      const parsed = JSON.parse(resultRaw);
      if (!parsed.ok) {
        const durationMs = Date.now() - startTs;
        pushHistory({
          id: runId,
          timestamp: new Date().toISOString(),
          engine: 'sqlite-local',
          mode,
          sourceDialect: srcDialect,
          destDialect: dstDialect,
          tablesCount: config.tables.length,
          rowsLoaded: 0,
          durationMs,
          status: 'ERROR',
          summary: String(parsed.error ?? 'Error en ejecución').slice(0, 120),
        });
        res.status(400).json({ ok: false, error: parsed.error || 'Error ejecutando la migración.' });
        return;
      }

      const totalRows = Array.isArray(parsed.reports)
        ? parsed.reports.reduce((acc: number, r: any) => acc + Number(r.rowsLoaded || 0), 0)
        : 0;
      const hasMismatch = Array.isArray(parsed.validation)
        ? parsed.validation.some((v: any) => v.status !== 'OK')
        : false;

      pushHistory({
        id: runId,
        timestamp: new Date().toISOString(),
        engine: 'sqlite-local',
        mode,
        sourceDialect: srcDialect,
        destDialect: dstDialect,
        tablesCount: Array.isArray(parsed.reports) ? parsed.reports.length : 0,
        rowsLoaded: totalRows,
        durationMs: Number(parsed.durationMs || Date.now() - startTs),
        status: hasMismatch ? 'MISMATCH' : 'OK',
        summary: `${totalRows} filas cargadas en ${parsed.reports.length} tabla(s) destino.`,
      });

      res.json({
        ...parsed,
        runId,
        sessionId,
      });
    } catch (err) {
      const durationMs = Date.now() - startTs;
      const message = err instanceof Error ? err.message : 'Error interno al ejecutar la migración.';
      pushHistory({
        id: runId,
        timestamp: new Date().toISOString(),
        engine: 'sqlite-local',
        mode,
        sourceDialect: srcDialect,
        destDialect: dstDialect,
        tablesCount: config.tables.length,
        rowsLoaded: 0,
        durationMs,
        status: 'ERROR',
        summary: message.slice(0, 120),
      });
      res.status(500).json({ ok: false, error: message });
    }
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`sqlmigrator Studio listo en http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error al iniciar el servidor:', err);
  process.exit(1);
});
