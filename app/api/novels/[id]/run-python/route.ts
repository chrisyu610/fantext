import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { getNovel } from "@/lib/data";

export const dynamic = "force-dynamic";

const TIMEOUT_MS = 60_000;

function runPython(bin: string, script: string, bookName: string, cwd: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(bin, [script, bookName], {
      cwd,
      windowsHide: true,
      env: process.env,
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Python 逾時（>${TIMEOUT_MS / 1000}s）`));
    }, TIMEOUT_MS);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

export async function POST(_: Request, ctx: RouteContext<"/api/novels/[id]/run-python">) {
  const { id } = await ctx.params;
  const novel = getNovel(id);
  if (!novel) {
    return Response.json({ ok: false, error: "找不到這本小說" }, { status: 404 });
  }

  const root = process.cwd();
  const bin = process.env.PYTHON_BIN?.trim() || "python";
  const script = process.env.ON_BOOK_SCRIPT?.trim()
    ? path.resolve(process.env.ON_BOOK_SCRIPT.trim())
    : path.join(root, "scripts", "on_book.py");

  if (!fs.existsSync(script)) {
    return Response.json(
      { ok: false, name: novel.name, error: `找不到腳本：${script}` },
      { status: 500 },
    );
  }

  try {
    const result = await runPython(bin, script, novel.name, root);
    const ok = result.code === 0;
    return Response.json(
      {
        ok,
        name: novel.name,
        code: result.code,
        stdout: result.stdout || undefined,
        stderr: result.stderr || undefined,
        error: ok ? undefined : result.stderr || `Python 結束碼 ${result.code}`,
      },
      { status: ok ? 200 : 500 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const hint =
      /ENOENT|not found|不是內部或外部命令/i.test(message)
        ? `無法執行 ${bin}，請確認已安裝 Python，或設定 PYTHON_BIN`
        : message;
    return Response.json({ ok: false, name: novel.name, error: hint }, { status: 500 });
  }
}
