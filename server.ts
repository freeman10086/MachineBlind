import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '15mb' }));

interface OcrTestRequest {
  imageBase64?: string;
  mimeType?: string;
  mode?: 'ocr' | 'describe';
}

app.post('/api/ocr-test', async (req, res) => {
  try {
    const { imageBase64, mimeType = 'image/png', mode = 'ocr' } = req.body as OcrTestRequest;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: '缺少有效的图像数据 (imageBase64)。' });
      return;
    }

    const allowedMime = ['image/png', 'image/jpeg', 'image/webp'];
    const safeMime = allowedMime.includes(mimeType) ? mimeType : 'image/png';
    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    if (!cleanBase64 || cleanBase64.length < 32) {
      res.status(400).json({ error: '图像 Base64 内容无效或为空。' });
      return;
    }

    const startedAt = Date.now();
    const prompt =
      mode === 'describe'
        ? '请严格描述你在这张图片中看到的主要物体、动物或内容，如果图中包含文字也请逐字抄录。保持简洁客观，不要猜测或解释干扰算法。'
        : '请只输出这张图片中你能识别出的文字内容，尽量按原始换行逐字抄录，不要添加任何开场白、解释、引号或总结。如果完全无法辨认任何文字，请只回复：[无法识别]';

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'image',
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      system_instruction:
        '你是一个客观的 OCR 与视觉识别评测器。仅依据图像可见像素输出识别结果，不添加多余评论。',
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const elapsedMs = Date.now() - startedAt;
    const text = (interaction.output_text ?? '').trim();

    res.json({
      text: text || '[无法识别]',
      model: 'gemini-helium',
      elapsedMs,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '未知错误';
    console.error('OCR test failed:', message);

    if (/403|PERMISSION_DENIED|API_KEY_INVALID|API key/i.test(message)) {
      res.status(403).json({
        error: 'Gemini API 密钥无效或未配置，请在 Settings > Secrets 中检查 GEMINI_API_KEY。',
      });
      return;
    }
    if (/429|RESOURCE_EXHAUSTED/i.test(message)) {
      res.status(429).json({
        error: '请求频率或配额已达上限 (429)，请稍后再试或在 Settings > Secrets 中切换计费密钥。',
      });
      return;
    }

    res.status(500).json({ error: `视觉模型识别请求失败：${message}` });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WaveShield Lab server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
