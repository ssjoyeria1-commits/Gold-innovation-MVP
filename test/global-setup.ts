import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

// Base de datos propia para las pruebas de integración; nunca toca dev.db.
export default function setup() {
  rmSync("vitest.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./vitest.db" }, stdio: "ignore" });
  return () => rmSync("vitest.db", { force: true });
}
