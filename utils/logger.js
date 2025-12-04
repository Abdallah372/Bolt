const fs = require("fs");
const path = require("path");

function logToFile(filename, content) {
  const filePath = path.join(__dirname, "..", "logs", filename);

  fs.appendFile(filePath, content + "\n", (err) => {
    if (err) {
      console.error("Failed to write log:", err);
    }
  });
}

module.exports = {
  logToFile,
};
