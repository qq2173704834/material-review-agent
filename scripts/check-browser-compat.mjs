import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const distDir = process.env.REVIEW_NEXT_DIST_DIR || ".next";
const staticRoot = path.resolve(distDir, "static");
const cssRoot = path.join(staticRoot, "css");

async function collectCss(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) return collectCss(target);
      return entry.isFile() && entry.name.endsWith(".css") ? [target] : [];
    }),
  );
  return nested.flat();
}

const files = await collectCss(cssRoot);
if (files.length === 0) throw new Error("未找到生产 CSS，请先运行 pnpm build。");

const errors = [];
for (const file of files) {
  const css = await readFile(file, "utf8");
  if (/@layer\b/iu.test(css)) errors.push(`${file}: 残留 @layer`);
  const declarations = /([\w-]+)\s*:\s*([^;{}]*oklch\([^;{}]*\)[^;{}]*);/giu;
  for (const match of css.matchAll(declarations)) {
    const position = match.index ?? 0;
    const blockStart = css.lastIndexOf("{", position);
    const prefix = css.slice(blockStart + 1, position);
    const fallbackPattern = new RegExp(`(?:^|;)\\s*${match[1]}\\s*:\\s*([^;{}]+)\\s*;?$`, "iu");
    const fallback = prefix.match(fallbackPattern)?.[1];
    if (!fallback || /oklch\(/iu.test(fallback)) {
      errors.push(`${file}: ${match[1]} 的 oklch() 缺少前置回退值`);
    }
  }
}

if (errors.length > 0) {
  throw new Error(`生产 CSS 兼容检查失败：\n${errors.join("\n")}`);
}

console.log(`CSS 兼容检查通过：${files.length} 个文件，无 @layer，oklch() 均有前置回退值。`);

const esCheckCli = path.resolve("node_modules/es-check/lib/cli/index.js");
const result = spawnSync(
  process.execPath,
  [esCheckCli, "es2020", `${distDir.replaceAll("\\", "/")}/static/chunks/**/*.js`],
  { stdio: "inherit" },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const browserApis = spawnSync(
  process.execPath,
  [
    esCheckCli,
    "checkBrowser",
    `${distDir.replaceAll("\\", "/")}/static/chunks/**/*.js`,
    "--checkFeatures",
    "--ignore",
    // These are targeted by the pre-hydration API fallbacks, or feature-gated in the WASM backend / Next polyfill chunk.
    "ArrayPrototypeAt,ObjectHasOwn,ArrayToSorted,Float16Array,Atomics,SharedArrayBuffer,SetIntersection",
  ],
  { stdio: "inherit" },
);
if (browserApis.error) throw browserApis.error;
if (browserApis.status !== 0) process.exit(browserApis.status ?? 1);
