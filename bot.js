// bot.js
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { Client } = require("whatsapp-web.js");
const { logToFile } = require("./utils/logger");

// تحميل جميع الأوامر تلقائياً
const commands = new Map();
const commandsPath = path.join(__dirname, "commands");

fs.readdirSync(commandsPath).forEach((file) => {
  if (file.endsWith(".js")) {
    const cmd = require(`./commands/${file}`);
    commands.set(cmd.name, cmd);
  }
});

console.log("✔ Loaded commands:", [...commands.keys()]);

const client = new Client({
  puppeteer: {
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
});

// QR
client.on("qr", (qr) => {
  console.log("\n⚡️ ===== QR CODE ===== ⚡️");
  console.log(
    `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
      qr
    )}`
  );
  console.log("\n⚡️ ===== ------- ===== ⚡️");
});

client.once("ready", () => {
  console.log("Client is ready!");
});

// استقبال الرسائل
client.on("message", async (msg) => {
  logToFile(
    "messages.log",
    `[${new Date().toISOString()}] FROM: ${msg.from} | TEXT: ${msg.body}`
  );

  if (!msg.body.startsWith("!")) return; // مش أمر

  const parts = msg.body.slice(1).split(" ");
  const commandName = parts[0].toLowerCase();
  const args = parts.slice(1);

  const command = commands.get(commandName);
  if (!command) {
    return msg.reply("❌ أمر غير معروف. استخدم: !help");
  }

  try {
    await command.run(msg, args);
  } catch (err) {
    logToFile("errors.log", `[CMD ERROR] ${commandName} - ${err}`);
    return msg.reply("⚠ يحصل خطأ أثناء تنفيذ الأمر.");
  }
});

// Errors
client.on("auth_failure", (m) => {
  logToFile("errors.log", `[AUTH FAILURE] ${new Date().toISOString()} - ${m}`);
});

client.on("disconnected", (reason) => {
  logToFile(
    "errors.log",
    `[DISCONNECTED] ${new Date().toISOString()} - ${reason}`
  );
});

client.initialize();
