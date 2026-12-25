import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { PerturbationConfig } from '../lib/types';
import { generatePythonScript } from '../lib/perturbationEngine';

interface PythonScriptModalProps {
  open: boolean;
  config: PerturbationConfig;
  onClose: () => void;
}

export function PythonScriptModal({ open, config, onClose }: PythonScriptModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const code = generatePythonScript(config);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Python 复现脚本"
    >
      <div className="bg-white border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Python 复现脚本 (OpenCV + NumPy)</h2>
            <p className="text-xs text-slate-500 mt-0.5">与当前左侧滑块参数同步，可用于本地批处理或接入 PyTorch 对抗评估。</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
            aria-label="关闭弹窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-auto bg-slate-950 text-slate-100 text-xs font-mono leading-relaxed">
          <pre className="whitespace-pre">{code}</pre>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between bg-slate-50">
          <span className="text-[11px] text-slate-500">
            依赖：<span className="font-mono text-slate-700">pip install opencv-python numpy</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '已复制代码' : '复制脚本'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
