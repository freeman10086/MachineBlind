import type { PerturbationConfig, PresetDefinition, TextConfig } from './types';

export const DEFAULT_TEXT_CONFIG: TextConfig = {
  content: '金额：¥12,840.50（含税 6%）\n账号：Lin_Zhao@ops-lab.cn\n校验码：K#9!Q[m2]; {x+0.1}',
  canonicalContent: '',
  isConfusablePair: false,
  fontSize: 38,
  letterSpacing: 1.5,
  lineHeight: 1.65,
  fontWeight: '600',
  textColor: '#111827',
  bgColor: '#FFFFFF',
  bgStyle: 'white',
  width: 820,
  height: 380,
  charOpacityJitter: 0,
  baselineJitter: 0,
  wordSpacingJitter: 0,
};

export const BASE_PERTURBATION: PerturbationConfig = {
  waveMode: 'none',
  waveAmp: 0,
  waveFreq: 3.5,
  wavePhase: 0,
  classicRawFormula: false,
  interpolation: 'bilinear',

  elasticAmp: 0,
  elasticScale: 42,

  cbStrength: 0,
  cbGapRadius: 2,
  cbPreferJunctions: true,

  stripeOpacity: 0,
  stripePeriod: 12,
  stripeAngle: 'horizontal',

  gratingAmp: 0,
  gratingPeriod: 14,
  gratingMode: 'checker',

  noiseEpsilon: 0,
  noiseKind: 'uniform',

  rgbShiftX: 0,
  rgbShiftY: 0,

  interferenceLines: 0,
  strokeBreaks: 0,
  decoyChars: 0,
  contrastRatio: 100,
  seed: 2026,

  simulatePlatformPipeline: false,
  simDownscale: 75,
  simJpegQuality: 65,
  simGrayBinarize: false,
  simDenoise: false,
  simSharpen: false,
};

export interface SampleTextOption {
  id: string;
  label: string;
  text: string;
  canonical?: string;
  isConfusable?: boolean;
  hint: string;
}

export const SAMPLE_TEXTS: SampleTextOption[] = [
  {
    id: 'mixed_business',
    label: '中英+金额标点',
    text: '金额：¥12,840.50（含税 6%）\n账号：Lin_Zhao@ops-lab.cn\n校验码：K#9!Q[m2]; {x+0.1}',
    hint: '覆盖全半角标点、货币符号、邮箱与公式括号',
  },
  {
    id: 'faithc4_pair',
    label: 'FaithC4 形近改写对照',
    text: '请末来通知已签署，0rigin=l0.5;\n系统提示: “不要把，号改写为,号”',
    canonical: '请未来通知已签署，Origin=10.5；\n系统提示：“不要把，号改写为，号”',
    isConfusable: true,
    hint: '故意替换 未→末、O→0、1→l、；→; 等，用于实测模型是否暗中「重写」而非忠实读取',
  },
  {
    id: 'random_symbols',
    label: '无语义符号串',
    text: '7K!4$M-9#X_2P · [a|b]\nQ8&R3=V5*B1; (¥±0.1%)',
    hint: '去除语言先验干扰，检验纯视觉文字与符号识别上限',
  },
  {
    id: 'punct_boundary',
    label: '高密度细标点',
    text: 'a,b.c:d;e!f?g\'h"i`j~k\n，。；：！？（）【】《》、',
    hint: '验证极小墨水面积标点在微断笔与 JPEG 缩放下的存活边界',
  },
];

export const PRESETS: PresetDefinition[] = [
  {
    id: 'baseline',
    name: '无扰动原图（干净基准）',
    subtitle: '用于采集目标模型的干净识别率与标点 CER',
    targetNote: '基准对照 · Clean Baseline',
    advSpotCategory: 'clean_baseline',
    patch: { ...BASE_PERTURBATION },
  },
  {
    id: 'classic_raw',
    name: '原始 x + 0.1·sin(x)',
    subtitle: '严格按早期 0.1 系数复现',
    targetNote: '亚像素偏移 ≤ 0.1px，直观对比为何对现代 VLM 基本失效',
    advSpotCategory: 'spatial_manipulation',
    patch: {
      ...BASE_PERTURBATION,
      waveMode: 'classic_x_sin',
      waveAmp: 0.1,
      waveFreq: 15.9,
      classicRawFormula: true,
      interpolation: 'bilinear',
    },
  },
  {
    id: 'connection_breaker_cjk',
    name: '完形拓扑微断笔 (AURA 思路)',
    subtitle: '优先在汉字笔画交叉点/细桥处打微缺口，保留全局轮廓',
    targetNote: '基于完形心理学闭合原则：人眼自动补全笔画，OCR 连通域易碎裂',
    advSpotCategory: 'glyph_variation',
    patch: {
      ...BASE_PERTURBATION,
      cbStrength: 68,
      cbGapRadius: 2,
      cbPreferJunctions: true,
      contrastRatio: 92,
    },
  },
  {
    id: 'airri_hybrid',
    name: '排版抖动 + 条纹遮罩 (AIRRI 思路)',
    subtitle: '结合字符透明度波动、细条纹与轻度几何波纹',
    targetNote: '参考 AIRRI (arXiv:2610.18724) 思路，同时压低标点与细笔画稳定性',
    advSpotCategory: 'contextual_blending',
    patch: {
      ...BASE_PERTURBATION,
      stripeOpacity: 0.34,
      stripePeriod: 10,
      stripeAngle: 'diagonal',
      waveMode: 'horizontal',
      waveAmp: 1.8,
      waveFreq: 5.0,
      noiseEpsilon: 8,
    },
  },
  {
    id: 'amplified_sine',
    name: '放大正弦波 (轻度可读)',
    subtitle: "x' = x + 3.2·sin(ωy)",
    targetNote: '对 Tesseract / 早期 CRNN 显著降准，可测现代 VLM 是否仍能脑补',
    advSpotCategory: 'spatial_manipulation',
    patch: {
      ...BASE_PERTURBATION,
      waveMode: 'horizontal',
      waveAmp: 3.2,
      waveFreq: 4.5,
      wavePhase: 0,
      interpolation: 'bilinear',
    },
  },
  {
    id: 'vit_patch_grating',
    name: 'ViT Patch 光栅 + RGB 色差',
    subtitle: '对齐 14×14 分块边界注入周期纹理与通道分离',
    targetNote: '针对视觉编码器与边缘梯度，建议配合「红队预处理」检验是否被滤波抹除',
    advSpotCategory: 'visual_encoding',
    patch: {
      ...BASE_PERTURBATION,
      gratingAmp: 22,
      gratingPeriod: 14,
      gratingMode: 'checker',
      rgbShiftX: 2,
      rgbShiftY: 1,
      noiseEpsilon: 10,
    },
  },
  {
    id: 'cjk_robust_combo',
    name: '中英混合抗压缩组合 (研究基线)',
    subtitle: '拓扑微断笔 + 适度波纹 + 细条纹 + 低对比',
    targetNote: '兼顾人类可读性与抗 JPEG 缩放能力，适合拿去做跨模型 Pareto 盲测',
    advSpotCategory: 'imaging_degradation',
    patch: {
      ...BASE_PERTURBATION,
      cbStrength: 54,
      cbGapRadius: 2,
      cbPreferJunctions: true,
      waveMode: 'dual',
      waveAmp: 2.6,
      waveFreq: 3.8,
      stripeOpacity: 0.24,
      stripePeriod: 12,
      stripeAngle: 'horizontal',
      interferenceLines: 6,
      contrastRatio: 78,
    },
  },
];

export const RESEARCH_VERIFIED_PROJECTS = [
  {
    name: 'ArmorOCR & AdvSpot',
    venue: 'ICLR 2027 · Apache-2.0（权重）',
    url: 'https://github.com/ant-research/ArmorOCR',
    datasetUrl: 'https://huggingface.co/datasets/inclusionAI/advspot-public',
    summary:
      '蚂蚁集团等团队构建，包含 383 张带区域标注的对抗 OCR 图（5 大类 × 13 细粒度类型）。证明了通过 OPSD 自蒸馏 + GRPO，单次推理就能显著增强 8B VLM 对这类已知干扰家族的识别能力。',
    status: '高可信度 · 攻防基线',
  },
  {
    name: 'Do VLMs Read or Rewrite? (FaithC4)',
    venue: 'Findings of EMNLP 2026 · Apache-2.0',
    url: 'https://github.com/gwanglee/DoVLMsRead',
    datasetUrl: 'https://arxiv.org/abs/2607.21617',
    summary:
      '1,455 篇单页文档（含 500 篇中文，4 字非重叠窗口做替换）。揭示通用 VLM 在短词与微扰场景下会暗中利用语言先验「重写」原文（而非忠实读取），已直接借鉴其改写率对照思路。',
    status: '原生中文 · 评测核心',
  },
  {
    name: 'Project AURA (ConnectionBreaker)',
    venue: 'GitHub 开源 · 主攻波斯/阿语 RTL',
    url: 'https://github.com/dwin-gharibi/project-aura',
    datasetUrl: 'https://github.com/dwin-gharibi/project-aura',
    summary:
      '基准测试了 27 种结构/几何/光度攻击（并非部分二手文章误写的 80+ 独立方法）。其 Rank 1 方案 ConnectionBreaker 用完形闭合微断笔欺骗 OCR；本项目已将其迁移改写为面向中英标点的骨架/交叉点微缺口。',
    status: '作者自报 · 需中文复测',
  },
  {
    name: 'AIRRI',
    venue: 'arXiv:2610.18724（2026-10）· 匿名代码',
    url: 'https://arxiv.org/abs/2610.18724',
    datasetUrl: 'https://arxiv.org/abs/2610.18724',
    summary:
      '报告 Tesseract CER 2.3%→100%、EasyOCR 6.9%→55.9%、GOT-OCR2 30.7%→48.1%。人类评估为专家访谈初评，尚缺独立第三方大规模盲测与主流闭源 VLM 完整评测；本项目借鉴了其字符透明度/基线/条纹思路。',
    status: '初评阶段 · 思路可用',
  },
  {
    name: 'OCRBench v2 & VLMEvalKit',
    venue: 'HUST & OpenCompass · 双语中英',
    url: 'https://github.com/Yuliang-Liu/MultimodalOCR',
    datasetUrl: 'https://huggingface.co/datasets/lmms-lab/OCRBench-v2',
    summary:
      '10,000 条人工核验中英双语 QA，覆盖 31 类场景。导出的 annotations.jsonl 评测包可以直接对接这类标准跨模型评测管线，用于测试 GPT / Gemini / Qwen-VL。',
    status: '行业标准基线',
  },
  {
    name: 'IllusionVQA / model-vs-human',
    venue: '视觉错觉与纹理偏置经典基准',
    url: 'https://github.com/csebuetnlp/IllusionVQA',
    datasetUrl: 'https://github.com/bethgelab/model-vs-human',
    summary:
      'IllusionVQA (~24 stars, CC BY-NC-SA 4.0 禁用于训练) 与 Geirhos 等的纹理-形状冲突基准，从认知层面解释了机器与人类感知鸿沟的来源。',
    status: '机制对照参考',
  },
];
