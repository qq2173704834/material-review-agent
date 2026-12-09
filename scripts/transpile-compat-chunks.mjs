import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadBindings, transform } from "next/dist/build/swc/index.js";

const distDir = process.env.REVIEW_NEXT_DIST_DIR || ".next";
const chunkRoot = path.resolve(distDir, "static/chunks");
await loadBindings();

async function collectJavaScript(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) return collectJavaScript(target);
      return entry.isFile() && entry.name.endsWith(".js") ? [target] : [];
    }),
  );
  return nested.flat();
}

const files = await collectJavaScript(chunkRoot);
for (let offset = 0; offset < files.length; offset += 4) {
  await Promise.all(
    files.slice(offset, offset + 4).map(async (file) => {
      const source = await readFile(file, "utf8");
      const output = await transform(source, {
        filename: file,
        sourceMaps: false,
        jsc: {
          target: "es2020",
          parser: { syntax: "ecmascript" },
        },
        module: { type: "es6" },
      });
      await writeFile(file, output.code);
    }),
  );
}

console.log(`生产 JS 已转换为 ES2020：${files.length} 个 chunk。`);
