import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, Download, Upload, AlertTriangle } from 'lucide-react';
import type { MigrationConfig } from '../types/migration';
import { exportToYaml, generateCliCommands, importFromYaml } from '../lib/yaml';

interface YamlCliViewProps {
  config: MigrationConfig;
  onApplyConfig: (next: MigrationConfig) => void;
  onCopy: (text: string, label: string) => void;
}

export function YamlCliView({ config, onApplyConfig, onCopy }: YamlCliViewProps) {
  const generated = exportToYaml(config);
  const [draft, setDraft] = useState(generated);
  const [parseError, setParseError] = useState<string | null>(null);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(generated);
    setParseError(null);
  }, [generated]);

  const commands = generateCliCommands(config);

  const handleApply = () => {
    const res = importFromYaml(draft);
    if (res.error || !res.config) {
      setParseError(res.error ?? 'Error al leer el YAML.');
      setAppliedMsg(null);
      return;
    }
    setParseError(null);
    onApplyConfig(res.config);
    setAppliedMsg('Configuración YAML aplicada al editor visual.');
    setTimeout(() => setAppliedMsg(null), 2500);
  };

  const handleDownload = () => {
    const blob = new Blob([generated], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'migration.yaml';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setDraft(content);
      const res = importFromYaml(content);
      if (res.error || !res.config) {
        setParseError(res.error ?? 'Archivo YAML inválido.');
      } else {
        setParseError(null);
        onApplyConfig(res.config);
        setAppliedMsg(`Archivo "${file.name}" importado correctamente.`);
        setTimeout(() => setAppliedMsg(null), 3000);
      }
    };
    reader.readAsText(file, 'utf-8');
    event.target.value = '';
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            YAML y comandos CLI
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Importa, edita o descarga tu archivo <span className="font-mono text-xs">migration.yaml</span>{' '}
            listo para ejecutar con Python.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".yaml,.yml"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Importar YAML
          </button>
          <button
            type="button"
            onClick={() => onCopy(generated, 'migration.yaml')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            Copiar YAML
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar migration.yaml
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Editor YAML */}
        <section className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono font-medium text-slate-700 dark:text-slate-300">
              migration.yaml
            </span>
            <button
              type="button"
              onClick={handleApply}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Aplicar cambios al editor visual
            </button>
          </div>
          {parseError && (
            <div className="px-5 py-2.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {parseError}
            </div>
          )}
          {appliedMsg && (
            <div className="px-5 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {appliedMsg}
            </div>
          )}
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            rows={26}
            className="w-full p-5 text-xs font-mono leading-relaxed bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none resize-y"
          />
        </section>

        {/* Comandos CLI */}
        <aside className="xl:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Comandos CLI listos
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Generados según los motores origen y destino seleccionados.
              </p>
            </div>

            {[
              { title: 'Instalar dependencias', cmd: commands.install },
              { title: 'Auto-descubrir esquemas', cmd: commands.discover },
              { title: 'Validar conteos', cmd: commands.validate },
              { title: 'Ejecutar migración', cmd: commands.run },
              { title: 'Ayuda integrada', cmd: commands.explain },
              { title: 'Asistente en terminal', cmd: commands.wizard },
            ].map((item) => (
              <div
                key={item.title}
                className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {item.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(item.cmd, item.title)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    Copiar
                  </button>
                </div>
                <pre className="text-xs font-mono text-slate-900 dark:text-slate-100 overflow-x-auto whitespace-pre-wrap break-all">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
