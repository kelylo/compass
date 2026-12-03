import { readFile } from "node:fs/promises";

export async function loadWorker() {
  const [workerSource, automationSource] = await Promise.all([
    readFile(new URL("../worker.js", import.meta.url), "utf8"),
    readFile(new URL("../meal_automation.js", import.meta.url), "utf8"),
  ]);
  const automationUrl = `data:text/javascript;base64,${Buffer.from(automationSource).toString("base64")}`;
  const bundledSource = workerSource.replace(
    'from "./meal_automation.js";',
    `from "${automationUrl}";`,
  );
  if (bundledSource === workerSource) throw new Error("Could not bundle the Worker meal automation import for tests.");
  const workerUrl = `data:text/javascript;base64,${Buffer.from(bundledSource).toString("base64")}`;
  return import(workerUrl);
}
