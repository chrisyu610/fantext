"use client";

import { useState } from "react";
import { isStaticSite, withBasePath } from "@/lib/rank";

type Status = "idle" | "loading" | "ok" | "error";

export function RunPythonButton({ novelId, novelName }: { novelId: string; novelName: string }) {
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  if (isStaticSite()) return null;

  async function run() {
    if (status === "loading") return;
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch(withBasePath(`/api/novels/${encodeURIComponent(novelId)}/run-python`), {
        method: "POST",
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        stdout?: string;
        stderr?: string;
      };
      if (!res.ok || !data.ok) {
        setStatus("error");
        setMessage(data.error || data.stderr || "執行失敗");
        return;
      }
      setStatus("ok");
      setMessage(data.stdout || `已對「${novelName}」執行 Python`);
    } catch {
      setStatus("error");
      setMessage("無法連線到伺服器");
    }
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={run}
        disabled={status === "loading"}
        className="inline-flex rounded-xl border border-border px-5 py-2.5 text-sm font-medium transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-60"
      >
        {status === "loading" ? "執行中…" : "執行 Python"}
      </button>
      {message && (
        <p
          className={`mt-2 text-sm ${status === "error" ? "text-red-600" : "text-muted"}`}
          role="status"
        >
          {message}
        </p>
      )}
    </div>
  );
}
