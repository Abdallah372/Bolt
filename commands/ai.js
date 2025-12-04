const ai = require("../utils/ai_handler");
const { logToFile } = require("../utils/logger");

module.exports = {
  name: "ai",

  run: async (msg, args) => {
    const channelId = msg.from;

    if (args.length === 0) {
      return msg.reply("📌 استخدم: !ai سؤالك");
    }

    const prompt = args.join(" ");

    // reset
    if (prompt.toLowerCase() === "reset" || prompt.toLowerCase() === "clear") {
      ai.clearMemory(channelId);
      return msg.reply("🧹 تم مسح ذاكرة المحادثة.");
    }

    try {
      const response = await ai.getResponse(prompt, channelId);
      msg.reply(response);
    } catch (err) {
      logToFile(
        "errors.log",
        `[AI ERROR] ${new Date().toISOString()} - ${err}`
      );
      msg.reply("⚠ حدث خطأ في خدمة الذكاء الاصطناعي.");
    }
  },
};
