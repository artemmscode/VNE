import { randomBytes, scryptSync } from "node:crypto";
import { run } from "../server/db.js";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
const login = process.argv[2] || "admin";
if (!process.stdin.isTTY) throw Error("Запустите в интерактивном терминале");
const rl = createInterface({
  input: process.stdin,
  output: new Writable({
    write(c, e, cb) {
      cb();
    },
  }),
  terminal: true,
});
process.stdout.write("Пароль (от 12 символов, ввод скрыт) ");
const password = await rl.question("");
process.stdout.write("\nПовторите пароль ");
const again = await rl.question("");
rl.close();
if (password.length > 512 || password.length < 12 || password !== again)
  throw Error("Пароли различаются или слишком короткие");
const salt = randomBytes(16).toString("hex");
run(
  "insert into admin_users(login,salt,hash) values(?,?,?)",
  login,
  salt,
  scryptSync(password, salt, 64).toString("hex"),
);
console.log("\nСоздан администратор", login);
