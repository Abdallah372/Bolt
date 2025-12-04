const { GoogleGenerativeAI } = require("@google/generative-ai");
const { logToFile } = require("./logger");

class ModelRouter {
  constructor() {
    this.providers = [
      { name: "gemini", type: "api", priority: 1 },
      { name: "mock", type: "fallback", priority: 99 },
    ];

    this.failureCounts = {};
    this.circuitOpen = {};
    this.lastFailureTime = {};

    for (const p of this.providers) {
      this.failureCounts[p.name] = 0;
      this.circuitOpen[p.name] = false;
      this.lastFailureTime[p.name] = 0;
    }

    this.CIRCUIT_BREAKER_RESET_SECONDS = 300;
    this.CIRCUIT_BREAKER_FAILURE_THRESHOLD = 3;

    this.RATE_LIMIT_WINDOW = 60;
    this.MAX_REQUESTS_PER_WINDOW = 10;
    this.requestHistory = {};

    this.conversationMemory = {};
    this.MAX_CONVERSATION_HISTORY = 10;

    // Gemini setup
    this.geminiKey = process.env.GEMINI_API_KEY;
    this.modelName = "gemini-1.5-flash";

    if (this.geminiKey) {
      try {
        const genAI = new GoogleGenerativeAI(this.geminiKey);
        this.geminiModel = genAI.getGenerativeModel({ model: this.modelName });
        console.log("✔ Gemini connected");
      } catch (err) {
        console.error("Gemini init failed:", err);
        this.geminiModel = null;
      }
    }
  }

  // ============= MAIN FUNCTION =============
  async getResponse(prompt, channelId) {
    if (this._isRateLimited(channelId)) {
      return "⏳ Slow down — too many messages.";
    }

    for (const provider of this.providers.sort(
      (a, b) => a.priority - b.priority
    )) {
      const name = provider.name;

      if (this.circuitOpen[name]) {
        if (
          Date.now() - this.lastFailureTime[name] >
          this.CIRCUIT_BREAKER_RESET_SECONDS * 1000
        ) {
          this.circuitOpen[name] = false;
          this.failureCounts[name] = 0;
        } else continue;
      }

      try {
        if (name === "gemini" && this.geminiModel) {
          return await this._callGemini(prompt, channelId);
        }

        if (provider.type === "fallback") {
          return this._mockResponse(prompt);
        }
      } catch (err) {
        this.failureCounts[name]++;
        this.lastFailureTime[name] = Date.now();
        logToFile("errors.log", `[AI FAIL] ${name}: ${err}`);

        if (
          this.failureCounts[name] >= this.CIRCUIT_BREAKER_FAILURE_THRESHOLD
        ) {
          this.circuitOpen[name] = true;
        }
      }
    }

    return "⚠ كل مزودي الذكاء الاصطناعي خارج الخدمة.";
  }

  // ============= MEMORY SYSTEM ===========
  _addToMemory(channelId, role, content) {
    if (!this.conversationMemory[channelId]) {
      this.conversationMemory[channelId] = [];
    }

    this.conversationMemory[channelId].push({ role, content });

    if (
      this.conversationMemory[channelId].length > this.MAX_CONVERSATION_HISTORY
    ) {
      this.conversationMemory[channelId] = this.conversationMemory[
        channelId
      ].slice(-this.MAX_CONVERSATION_HISTORY);
    }
  }

  _getContext(channelId) {
    const conv = this.conversationMemory[channelId] || [];
    return conv
      .map((m) => `${m.role === "user" ? "User" : "Bolt"}: ${m.content}`)
      .join("\n");
  }

  clearMemory(channelId) {
    delete this.conversationMemory[channelId];
  }

  // ============= RATE LIMIT =============
  _isRateLimited(channelId) {
    const now = Date.now();
    const windowMs = this.RATE_LIMIT_WINDOW * 1000;

    if (!this.requestHistory[channelId]) {
      this.requestHistory[channelId] = [];
    }

    this.requestHistory[channelId] = this.requestHistory[channelId].filter(
      (t) => now - t < windowMs
    );

    if (this.requestHistory[channelId].length >= this.MAX_REQUESTS_PER_WINDOW) {
      return true;
    }

    this.requestHistory[channelId].push(now);

    return false;
  }

  // ============= GEMINI =============
  async _callGemini(prompt, channelId) {
    // ====== SYSTEM PROMPT ======
    const systemPrompt = `
Your name is Bolt.
You are a WhatsApp bot.
Your job:
- Give short, direct, helpful answers.
- تجنب اللف والدوران.
- لو المستخدم يسأل عن تقنية → اجابه تقنية مباشرة.
- لو المستخدم يسأل دينيًا → رد مختصر من الكتاب والسنة بدون رأي.
- لو المستخدم يطلب كود → أعطه كود نظيف.
- ممنوع تكذب، ممنوع تعطي معلومات مش مؤكدة.
- استخدم لغة بسيطة جدًا لأنها محادثة واتس أب.
- ركّز أن الردود تكون مختصرة، واضحة، بدون مقدمات.
- سيدك إسمه عبدالله العبادي وأنت مخلص له جدا.

`;

    let context = "";
    if (channelId) context = this._getContext(channelId);

    const finalPrompt =
      systemPrompt +
      (context ? `\n\nConversation:\n${context}` : "") +
      `\n\nUser: ${prompt}\nBolt: `;

    this._addToMemory(channelId, "user", prompt);

    const result = await this.geminiModel.generateContent(finalPrompt);
    const text = result.response.text();

    this._addToMemory(channelId, "assistant", text);

    return text;
  }

  // ============= FALLBACK =============
  _mockResponse(prompt) {
    return `Bolt(mock): ${prompt}`;
  }
}

module.exports = new ModelRouter();
