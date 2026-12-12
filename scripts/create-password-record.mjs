import { pbkdf2Sync, randomBytes } from "node:crypto";

function readHidden(prompt) {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) {
    throw new Error("Spusť skript v interaktivním terminálu.");
  }
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    let value = "";
    process.stdout.write(prompt);
    input.setEncoding("utf8");
    input.setRawMode(true);
    input.resume();
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          input.off("data", onData);
          input.setRawMode(false);
          process.stdout.write("\n");
          reject(new Error("Zrušeno."));
          return;
        }
        if (character === "\r" || character === "\n") {
          input.off("data", onData);
          input.setRawMode(false);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (character === "\u0008" || character === "\u007f") {
          value = value.slice(0, -1);
        } else if (character >= " ") {
          value += character;
        }
      }
    };
    input.on("data", onData);
  });
}

const password = await readHidden("Nove heslo (alespon 12 znaku): ");
const confirmation = await readHidden("Zopakujte heslo: ");
if (password.length < 12) throw new Error("Heslo musí mít alespoň 12 znaků.");
if (password !== confirmation) throw new Error("Hesla se neshodují.");

const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 600_000, 32, "sha256");
process.stdout.write(
  `${JSON.stringify(
    {
      version: 1,
      algorithm: "PBKDF2-SHA256",
      iterations: 600_000,
      salt: salt.toString("hex"),
      hash: hash.toString("hex"),
    },
    null,
    2,
  )}\n`,
);
