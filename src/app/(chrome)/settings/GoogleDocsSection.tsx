"use client";

import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { CheckIcon } from "@/components/ui/Icon";
import { Popup } from "@/components/ui/Popup";
import { AppConfig, getConfig, saveConfig } from "@/lib/localStore";
import { getGoogleAccessToken } from "@/lib/google-auth";
import { DOCS_SCOPE } from "@/lib/google-docs";
import { resolveGoogleClientId } from "@/lib/google-config";

/** Google's pages each step of setting it up is done on. */
const CONSOLE = {
  project: "https://console.cloud.google.com/projectcreate",
  api: "https://console.cloud.google.com/apis/library/docs.googleapis.com",
  consent: "https://console.cloud.google.com/auth/overview",
  client: "https://console.cloud.google.com/auth/clients/create",
};

/**
 * Saving a write-up to Google Docs: one line in Settings — whether it's set up, and the way to set it up — with the
 * Client ID itself never shown there. Its window has the steps to get one from Google, each with its link, then the
 * place to paste it, and "Connect" to try Google's sign-in with it (the same as "Save to Doc" uses) before leaving.
 * Kept in this browser's config, synced with your account.
 */
export function GoogleDocsSection({ config, onChange }: { config: AppConfig; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const saved = Boolean(config.googleClientId?.trim());
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-ink-secondary">
          Save write-ups to Google Docs · <span className={saved ? "text-status-good" : "text-ink-muted"}>{saved ? "set up" : "not set up"}</span>
        </span>
        <button type="button" onClick={() => setOpen(true)} className="shrink-0 text-sm font-bold text-ink-primary underline decoration-dotted">
          {saved ? "Change" : "Set up"}
        </button>
      </div>
      <Popup title="Google Docs" open={open} onClose={() => setOpen(false)}>
        <GoogleDocsSetup config={config} onChange={onChange} />
      </Popup>
    </>
  );
}

const STEP_LINK = "font-bold text-ink-primary underline decoration-dotted";

function GoogleDocsSetup({ config, onChange }: { config: AppConfig; onChange: () => void }) {
  const [draftClientId, setDraftClientId] = useState(config.googleClientId ?? "");
  const [status, setStatus] = useState<"idle" | "connecting" | "connected" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const savedClientId = config.googleClientId?.trim() || "";
  const isDirty = draftClientId.trim() !== savedClientId;
  const origin = typeof window !== "undefined" ? window.location.origin : "https://commish.win";

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    saveConfig({ ...getConfig(), googleClientId: draftClientId.trim() || null });
    setStatus("idle");
    setError(null);
    onChange();
  }

  async function handleConnect() {
    const clientId = resolveGoogleClientId(draftClientId);
    if (!clientId) {
      setStatus("error");
      setError("Paste a Client ID first.");
      return;
    }
    setStatus("connecting");
    setError(null);
    try {
      await getGoogleAccessToken(clientId, DOCS_SCOPE);
      setStatus("connected");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Sign-in was cancelled or failed.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-xs text-ink-secondary">
        <li>
          <a href={CONSOLE.project} target="_blank" rel="noreferrer" className={STEP_LINK}>
            Create a Google Cloud project
          </a>{" "}
          (any name).
        </li>
        <li>
          <a href={CONSOLE.api} target="_blank" rel="noreferrer" className={STEP_LINK}>
            Enable the Google Docs API
          </a>
          .
        </li>
        <li>
          <a href={CONSOLE.consent} target="_blank" rel="noreferrer" className={STEP_LINK}>
            Set up the consent screen
          </a>
          : External, then add your Google email as a test user.
        </li>
        <li>
          <a href={CONSOLE.client} target="_blank" rel="noreferrer" className={STEP_LINK}>
            Create an OAuth client
          </a>
          : Web application, with <span className="font-mono text-ink-primary">{origin}</span> under Authorized JavaScript origins.
        </li>
        <li>Copy its Client ID, paste it below, Save, then Connect.</li>
      </ol>

      <form onSubmit={handleSave} className="flex flex-col gap-2">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium text-ink-secondary">OAuth Client ID</span>
          <input
            value={draftClientId}
            onChange={(e) => {
              setDraftClientId(e.target.value);
              setStatus("idle");
            }}
            placeholder="1234567890-abc123.apps.googleusercontent.com"
            className="w-full min-w-0 border border-border bg-transparent px-3 py-2 font-mono text-sm text-ink-primary outline-none focus:border-ink-primary"
          />
        </label>
        <div className="flex gap-2">
          <IconButton icon={<CheckIcon />} label="Save" type="submit" variant="primary" disabled={!isDirty} />
          <IconButton
            icon={<CheckIcon />}
            label={status === "connecting" ? "Connecting…" : status === "connected" ? "Connected" : "Connect"}
            onClick={handleConnect}
            disabled={status === "connecting" || !draftClientId.trim()}
            variant="bare"
          />
        </div>
      </form>

      {error ? <p className="text-xs text-status-critical">{error}</p> : null}
    </div>
  );
}
