import { useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Code2, RotateCcw, Shuffle, Upload } from 'lucide-react';
import type {
  BackgroundStyle,
  PerturbationConfig,
  SourceMode,
  TextConfig,
  WaveMode,
} from '../lib/types';
import { ADVSPOT_CATEGORY_LABELS } from '../lib/types';
import { PRESETS, SAMPLE_TEXTS } from '../lib/presets';

interface ParameterPanelProps {
  sourceMode: SourceMode;
  onSourceModeChange: (mode: SourceMode) => void;
  textConfig: TextConfig;
  onTextConfigChange: (next: TextConfig) => void;
  uploadedImageName: string | null;
  onUploadImage: (file: File) => void;
  config: PerturbationConfig;
  onConfigChange: (next: PerturbationConfig) => void;
  activePresetId: string | null;
  onApplyPreset: (presetId: string) => void;
  onReset: () => void;
  onOpenScriptModal: () => void;
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  hint?: string;
}

function SliderRow({ label, value, min, max, step = 1, unit = '', format, onChange, hint }: SliderRowProps) {
  const display = format ? format(value) : `${value}${unit}`;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-700 font-medium">{label}</span>
        <span className="font-mono tabular-nums text-slate-900">{display}</span>
      </div>
      <input
        type="range"
        className="lab-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <p className="text-[11px] leading-snug text-slate-500">{hint}</p>}
    </div>
  );
}

interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  summary?: string;
  children: React.ReactNode;
}

function ControlSection({ title, defaultOpen = true, summary, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-200">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between py-3 px-4 text-left hover:bg-slate-50 transition-colors"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
          <span className="text-[13px] font-semibold text-slate-800 truncate">{title}</span>
        </div>
        {summary && <span className="text-[11px] font-mono tabular-nums text-slate-500 ml-2 shrink-0">{summary}</span>}
      </button>
      {open && <div className="px-4 pb-4 pt-1 space-y-3.5">{children}</div>}
    </div>
  );
}

export function ParameterPanel({
  sourceMode,
  onSourceModeChange,
  textConfig,
  onTextConfigChange,
  uploadedImageName,
  onUploadImage,
  config,
  onConfigChange,
  activePresetId,
  onApplyPreset,
  onReset,
  onOpenScriptModal,
}: ParameterPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const patchConfig = (partial: Partial<PerturbationConfig>) => {
    onConfigChange({ ...config, ...partial });
  };

  const patchText = (partial: Partial<TextConfig>) => {
    onTextConfigChange({ ...textConfig, ...partial });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadImage(file);
    e.target.value = '';
  };

  const activePreset = PRESETS.find((p) => p.id === activePresetId);

  const waveOptions: { id: WaveMode; label: string }[] = [
    { id: 'none', label: '关闭' },
    { id: 'classic_x_sin', label: 'x+sin(x)' },
    { id: 'horizontal', label: '水平波' },
    { id: 'vertical', label: '垂直波' },
    { id: 'dual', label: '双轴波' },
  ];

  const bgStyles: { id: BackgroundStyle; label: string }[] = [
    { id: 'white', label: '纯白' },
    { id: 'paper', label: '纸纹' },
    { id: 'subtle_grid', label: '细格' },
    { id: 'low_contrast', label: '低对比' },
  ];

  return (
    <aside className="w-full lg:w-[356px] shrink-0 bg-white border border-slate-200 flex flex-col">
      {/* Panel header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-900">输入源与扰动参数</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => patchConfig({ seed: Math.floor(Math.random() * 99999) + 1 })}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors whitespace-nowrap shrink-0"
            title="随机刷新断笔、噪声与干扰分布"
          >
            <Shuffle className="w-3 h-3" />
            <span>换种子</span>
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>重置</span>
          </button>
        </div>
      </div>

      {/* Presets quick select */}
      <div className="p-4 border-b border-slate-200 space-y-2 bg-slate-50/60">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-600">实验预设方案</span>
          {activePreset && (
            <span className="text-[10px] font-mono text-slate-500 truncate">
              {ADVSPOT_CATEGORY_LABELS[activePreset.advSpotCategory]}
            </span>
          )}
        </div>
        <select
          value={activePresetId ?? 'custom'}
          onChange={(e) => {
            if (e.target.value !== 'custom') onApplyPreset(e.target.value);
          }}
          className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 text-slate-900 rounded focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
        >
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {activePresetId === null && <option value="custom">自定义参数组合</option>}
        </select>
        {activePreset && (
          <p className="text-[11px] leading-relaxed text-slate-500">{activePreset.targetNote}</p>
        )}
      </div>

      {/* 01. Source Input */}
      <ControlSection title="01. 中英标点文本 / 图片源" defaultOpen={true}>
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded">
          <button
            type="button"
            onClick={() => onSourceModeChange('text')}
            className={`py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              sourceMode === 'text' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            生成测试文字
          </button>
          <button
            type="button"
            onClick={() => onSourceModeChange('image')}
            className={`py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              sourceMode === 'image' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            上传本地图片
          </button>
        </div>

        {sourceMode === 'text' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_TEXTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  title={s.hint}
                  onClick={() =>
                    patchText({
                      content: s.text,
                      canonicalContent: s.canonical ?? '',
                      isConfusablePair: Boolean(s.isConfusable),
                    })
                  }
                  className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 hover:text-slate-900 rounded transition-colors whitespace-nowrap"
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-600 font-medium">实际渲染文本（图中真值）</span>
                <label className="inline-flex items-center gap-1 text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={textConfig.isConfusablePair}
                    onChange={(e) => patchText({ isConfusablePair: e.target.checked })}
                    className="accent-blue-700"
                  />
                  <span>FaithC4 改写对照</span>
                </label>
              </div>
              <textarea
                rows={3}
                value={textConfig.content}
                onChange={(e) => patchText({ content: e.target.value })}
                placeholder="输入中英文及标点特殊字符..."
                className="w-full px-2.5 py-2 text-xs leading-relaxed font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
              />
            </div>

            {textConfig.isConfusablePair && (
              <div className="space-y-1 p-2.5 bg-slate-50 border border-slate-200 rounded">
                <label className="block text-[11px] font-medium text-slate-700">
                  原始未替换词句（用于计算模型「暗中改写率」）
                </label>
                <textarea
                  rows={2}
                  value={textConfig.canonicalContent}
                  onChange={(e) => patchText({ canonicalContent: e.target.value })}
                  placeholder="例如：请未来通知已签署，Origin=10.5；"
                  className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <SliderRow
                label="字号"
                value={textConfig.fontSize}
                min={20}
                max={68}
                unit="px"
                onChange={(v) => patchText({ fontSize: v })}
              />
              <SliderRow
                label="字距"
                value={textConfig.letterSpacing}
                min={-2}
                max={12}
                step={0.5}
                unit="px"
                onChange={(v) => patchText({ letterSpacing: v })}
              />
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">底图风格</span>
              <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-100 rounded">
                {bgStyles.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => patchText({ bgStyle: st.id })}
                    className={`py-1 text-[11px] font-medium rounded-sm transition-colors whitespace-nowrap ${
                      textConfig.bgStyle === st.id
                        ? 'bg-white text-slate-900 border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-5 px-3 border border-dashed border-slate-300 hover:border-blue-600 hover:bg-blue-50/40 rounded flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-4 h-4 text-slate-500" />
              <span className="text-xs font-medium text-slate-700">
                {uploadedImageName ? `已载入：${uploadedImageName}` : '点击选择图片（PNG / JPG / WebP）'}
              </span>
              <span className="text-[11px] text-slate-400">最大边自动等比限至 1024px 以便实时预览</span>
            </button>
          </div>
        )}
      </ControlSection>

      {/* 02. AURA ConnectionBreaker (Gestalt Closure for CJK + Punct) */}
      <ControlSection
        title="02. 拓扑微断笔 (AURA 完形思路)"
        defaultOpen={true}
        summary={config.cbStrength > 0 ? `强度 ${config.cbStrength} / r=${config.cbGapRadius}` : '未启用'}
      >
        <SliderRow
          label="微缺口密度/强度"
          value={config.cbStrength}
          min={0}
          max={100}
          onChange={(v) => patchConfig({ cbStrength: v })}
          hint="沿文字实际墨水像素打缺口，保留全局字形轮廓以利人类完形补全。"
        />
        {config.cbStrength > 0 && (
          <>
            <SliderRow
              label="缺口半径"
              value={config.cbGapRadius}
              min={1}
              max={4}
              unit=" px"
              onChange={(v) => patchConfig({ cbGapRadius: v })}
              hint="中英文细标点（如 . , : ;）建议使用 1–2px，避免标点整体消失。"
            />
            <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={config.cbPreferJunctions}
                onChange={(e) => patchConfig({ cbPreferJunctions: e.target.checked })}
                className="mt-0.5 accent-blue-700"
              />
              <span>优先切断笔画交叉点与细桥（针对汉字结构与连笔）</span>
            </label>
          </>
        )}
      </ControlSection>

      {/* 03. AIRRI Typography Jitter & Stripe Overlay */}
      <ControlSection
        title="03. 排版抖动与条纹 (AIRRI 思路)"
        defaultOpen={false}
        summary={
          textConfig.charOpacityJitter === 0 &&
          textConfig.baselineJitter === 0 &&
          textConfig.wordSpacingJitter === 0 &&
          config.stripeOpacity === 0
            ? '未启用'
            : `条纹 ${Math.round(config.stripeOpacity * 100)}%`
        }
      >
        {sourceMode === 'text' && (
          <div className="space-y-3 pb-2 border-b border-slate-100">
            <SliderRow
              label="单字符透明度波动"
              value={textConfig.charOpacityJitter}
              min={0}
              max={0.7}
              step={0.05}
              format={(v) => `-${Math.round(v * 100)}%`}
              onChange={(v) => patchText({ charOpacityJitter: v })}
            />
            <SliderRow
              label="字符基线垂直抖动"
              value={textConfig.baselineJitter}
              min={0}
              max={8}
              step={0.5}
              unit=" px"
              onChange={(v) => patchText({ baselineJitter: v })}
            />
            <SliderRow
              label="字符/词间距微扰"
              value={textConfig.wordSpacingJitter}
              min={0}
              max={8}
              step={0.5}
              unit=" px"
              onChange={(v) => patchText({ wordSpacingJitter: v })}
            />
          </div>
        )}
        <SliderRow
          label="半透明条纹遮罩不透明度"
          value={config.stripeOpacity}
          min={0}
          max={0.75}
          step={0.02}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(v) => patchConfig({ stripeOpacity: v })}
        />
        {config.stripeOpacity > 0 && (
          <>
            <SliderRow
              label="条纹周期"
              value={config.stripePeriod}
              min={6}
              max={24}
              unit=" px"
              onChange={(v) => patchConfig({ stripePeriod: v })}
            />
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded">
              <button
                type="button"
                onClick={() => patchConfig({ stripeAngle: 'horizontal' })}
                className={`py-1 text-[11px] rounded-sm ${
                  config.stripeAngle === 'horizontal' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600'
                }`}
              >
                水平细条纹
              </button>
              <button
                type="button"
                onClick={() => patchConfig({ stripeAngle: 'diagonal' })}
                className={`py-1 text-[11px] rounded-sm ${
                  config.stripeAngle === 'diagonal' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600'
                }`}
              >
                斜向 30° 条纹
              </button>
            </div>
          </>
        )}
      </ControlSection>

      {/* 04. Sinusoidal Geometric Distortion */}
      <ControlSection
        title="04. 正弦波纹与弹性形变"
        defaultOpen={false}
        summary={
          config.waveMode === 'none' && config.elasticAmp === 0
            ? '未启用'
            : `A=${config.waveMode === 'classic_x_sin' && config.classicRawFormula ? '0.1' : config.waveAmp.toFixed(1)}`
        }
      >
        <div className="grid grid-cols-5 gap-0.5 p-0.5 bg-slate-100 rounded">
          {waveOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                patchConfig({
                  waveMode: opt.id,
                  waveAmp: opt.id !== 'none' && config.waveAmp === 0 ? 3.2 : config.waveAmp,
                  classicRawFormula: opt.id === 'classic_x_sin' ? config.classicRawFormula : false,
                })
              }
              className={`py-1.5 text-[11px] font-medium rounded-sm transition-colors whitespace-nowrap ${
                config.waveMode === opt.id
                  ? 'bg-white text-blue-700 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {config.waveMode === 'classic_x_sin' && (
          <label className="flex items-start gap-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 p-2.5 rounded cursor-pointer">
            <input
              type="checkbox"
              checked={config.classicRawFormula}
              onChange={(e) => patchConfig({ classicRawFormula: e.target.checked })}
              className="mt-0.5 accent-blue-700"
            />
            <span>
              严格锁定为原始 <span className="font-mono text-slate-900">x&apos; = x + 0.1·sin(x)</span>
            </span>
          </label>
        )}

        {config.waveMode !== 'none' && !(config.waveMode === 'classic_x_sin' && config.classicRawFormula) && (
          <>
            <SliderRow
              label="振幅 A"
              value={config.waveAmp}
              min={0}
              max={14}
              step={0.1}
              format={(v) => `${v.toFixed(1)} px`}
              onChange={(v) => patchConfig({ waveAmp: v })}
            />
            <SliderRow
              label="频率 ω"
              value={config.waveFreq}
              min={0.5}
              max={16}
              step={0.1}
              format={(v) => `${v.toFixed(1)} 周期/100px`}
              onChange={(v) => patchConfig({ waveFreq: v })}
            />
          </>
        )}

        <SliderRow
          label="低频弹性形变"
          value={config.elasticAmp}
          min={0}
          max={12}
          step={0.5}
          format={(v) => `${v.toFixed(1)} px`}
          onChange={(v) => patchConfig({ elasticAmp: v })}
        />
      </ControlSection>

      {/* 05. ViT Patch Grating, Noise & Occlusion */}
      <ControlSection
        title="05. ViT 光栅 / 噪声 / 干扰线"
        defaultOpen={false}
        summary={
          config.gratingAmp === 0 &&
          config.noiseEpsilon === 0 &&
          config.interferenceLines === 0 &&
          config.contrastRatio === 100
            ? '未启用'
            : `ε=${config.noiseEpsilon} / 线${config.interferenceLines}`
        }
      >
        <SliderRow
          label="周期光栅强度"
          value={config.gratingAmp}
          min={0}
          max={48}
          format={(v) => `±${v}/255`}
          onChange={(v) => patchConfig({ gratingAmp: v })}
        />
        {config.gratingAmp > 0 && (
          <SliderRow
            label="光栅周期"
            value={config.gratingPeriod}
            min={4}
            max={28}
            unit=" px"
            onChange={(v) => patchConfig({ gratingPeriod: v })}
          />
        )}
        <SliderRow
          label="L∞ 有界像素噪声 ε"
          value={config.noiseEpsilon}
          min={0}
          max={48}
          format={(v) => `${v}/255`}
          onChange={(v) => patchConfig({ noiseEpsilon: v })}
        />
        <div className="grid grid-cols-2 gap-3">
          <SliderRow
            label="RGB 横向色差"
            value={config.rgbShiftX}
            min={0}
            max={8}
            unit="px"
            onChange={(v) => patchConfig({ rgbShiftX: v })}
          />
          <SliderRow
            label="对比度"
            value={config.contrastRatio}
            min={25}
            max={100}
            unit="%"
            onChange={(v) => patchConfig({ contrastRatio: v })}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <SliderRow
            label="交叉干扰线"
            value={config.interferenceLines}
            min={0}
            max={20}
            unit="条"
            onChange={(v) => patchConfig({ interferenceLines: v })}
          />
          <SliderRow
            label="背景干扰字"
            value={config.decoyChars}
            min={0}
            max={30}
            unit="个"
            onChange={(v) => patchConfig({ decoyChars: v })}
          />
        </div>
      </ControlSection>

      {/* 06. Red-Team Preprocessing & Platform Compression */}
      <ControlSection
        title="06. 红队预处理与压缩模拟"
        defaultOpen={false}
        summary={
          config.simulatePlatformPipeline ||
          config.simDenoise ||
          config.simSharpen ||
          config.simGrayBinarize
            ? '已开启'
            : '关闭'
        }
      >
        <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={config.simulatePlatformPipeline}
            onChange={(e) => patchConfig({ simulatePlatformPipeline: e.target.checked })}
            className="mt-0.5 accent-blue-700"
          />
          <span>模拟平台上传：降采样 + JPEG 有损压缩往返</span>
        </label>
        {config.simulatePlatformPipeline && (
          <div className="grid grid-cols-2 gap-3">
            <SliderRow
              label="等比缩放"
              value={config.simDownscale}
              min={40}
              max={100}
              unit="%"
              onChange={(v) => patchConfig({ simDownscale: v })}
            />
            <SliderRow
              label="JPEG 质量"
              value={config.simJpegQuality}
              min={20}
              max={95}
              format={(v) => `Q${v}`}
              onChange={(v) => patchConfig({ simJpegQuality: v })}
            />
          </div>
        )}
        <div className="pt-2 border-t border-slate-100 space-y-2 text-[11px] text-slate-700">
          <div className="text-slate-500">模拟 OCR / Agentic 解码前清洗：</div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.simDenoise}
              onChange={(e) => patchConfig({ simDenoise: e.target.checked })}
              className="accent-blue-700"
            />
            <span>3×3 均值平滑去噪（检验高频光栅/噪声存活）</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.simSharpen}
              onChange={(e) => patchConfig({ simSharpen: e.target.checked })}
              className="accent-blue-700"
            />
            <span>边缘锐化滤波（模拟放大增强）</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.simGrayBinarize}
              onChange={(e) => patchConfig({ simGrayBinarize: e.target.checked })}
              className="accent-blue-700"
            />
            <span>Otsu 灰度二值化（检验色差/条纹/低对比存活）</span>
          </label>
        </div>
      </ControlSection>

      {/* Script Export */}
      <div className="p-4 mt-auto">
        <button
          type="button"
          onClick={onOpenScriptModal}
          className="w-full py-2 px-3 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium rounded inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Code2 className="w-3.5 h-3.5 text-slate-500" />
          <span>查看 / 复制 Python 复现脚本</span>
        </button>
      </div>
    </aside>
  );
}
