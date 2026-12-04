export const PROVIDERS = [
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"],
    note: "便宜、中文自然，适合逐段改写。reasoner 更慢，不建议批量。",
  },
  {
    id: "qwen",
    label: "通义千问 / DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    models: ["qwen-plus", "qwen-max", "qwen-turbo", "qwen3-235b-a22b"],
    note: "国内直连稳定，qwen-plus 性价比高。",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o-mini"],
    note: "需要可访问 OpenAI 的网络环境，成本较高。",
  },
  {
    id: "moonshot",
    label: "Kimi / Moonshot",
    baseUrl: "https://api.moonshot.cn/v1",
    models: ["moonshot-v1-32k", "moonshot-v1-8k", "kimi-k2-0905-preview"],
    note: "长文本能力强，适合整章。",
  },
  {
    id: "zhipu",
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm-4-flash", "glm-4-plus", "glm-4.5"],
    note: "flash 便宜适合跑量，plus/4.5 质量更好。",
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    baseUrl: "https://api.siliconflow.cn/v1",
    models: ["deepseek-ai/DeepSeek-V3", "Qwen/Qwen3-32B", "Qwen/Qwen2.5-72B-Instruct"],
    note: "一个 Key 切多个开源模型，方便 A/B。",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    models: ["openai/gpt-4.1-mini", "anthropic/claude-sonnet-4", "google/gemini-2.5-pro", "deepseek/deepseek-chat"],
    note: "一个 Key 接多家模型。",
  },
  {
    id: "ollama",
    label: "Ollama 本地",
    baseUrl: "http://127.0.0.1:11434/v1",
    models: ["qwen2.5:14b", "qwen2.5:7b", "llama3.1:8b"],
    note: "完全本地，不需要 Key。",
  },
  {
    id: "custom",
    label: "自定义 OpenAI 兼容",
    baseUrl: "",
    models: [],
    note: "任何兼容 /chat/completions 的服务。",
  },
];

export function getProvider(id) {
  return PROVIDERS.find((provider) => provider.id === id) || PROVIDERS[0];
}
