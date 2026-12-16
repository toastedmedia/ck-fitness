"use client";
import { useState } from "react";
import { uploadSeriesPicture } from "@/app/admin/emails/series/actions";

/** Picture for one automation email: uploads as soon as it is chosen; kept when the form is saved. */
export function StepPicture({
  name,
  path: startPath,
  url: startUrl,
}: {
  name: string;
  path: string;
  url: string | null;
}) {
  const [path, setPath] = useState(startPath);
  const [url, setUrl] = useState(startUrl);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [bad, setBad] = useState(false);

  const say = (text: string, isBad = false) => {
    setNote(text);
    setBad(isBad);
  };
  const choose = async (file: File | undefined, input: HTMLInputElement) => {
    if (!file) return;
    if (file.size > 2_097_152) {
      input.value = "";
      return say("That file is over 2 MB. Choose a smaller one.", true);
    }
    setBusy(true);
    say("Uploading…");
    try {
      const form = new FormData();
      form.set("image", file);
      const r = await uploadSeriesPicture(form);
      if (r.path) {
        setPath(r.path);
        setUrl(r.url ?? null);
        say("New picture added. Press Save automation to keep it.");
      } else say(r.error ?? "The picture did not upload. Try again.", true);
    } catch {
      say("The picture did not upload. Try again.", true);
    }
    input.value = "";
    setBusy(false);
  };
  return (
    <div className="sm:col-span-2">
      <input type="hidden" name={name} value={path} />
      <label className="block text-xs font-bold text-brand">
        Picture or GIF (optional, up to 2 MB)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          disabled={busy}
          onChange={(e) => void choose(e.target.files?.[0], e.target)}
          className="mt-1 block text-sm font-normal"
        />
      </label>
      {path && url ? (
        <div className="mt-2 flex flex-wrap items-end gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="Picture in this email"
            className="max-h-40 w-auto rounded-xl border border-line"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPath("");
              setUrl(null);
              say("Picture removed. Press Save automation to keep the change.");
            }}
            className="min-h-10 rounded-full px-4 text-xs font-bold text-brand ring-1 ring-line"
          >
            Remove picture
          </button>
        </div>
      ) : null}
      <p
        className={`mt-1 text-xs ${bad ? "text-danger" : "text-muted"}`}
        role={bad ? "alert" : "status"}
      >
        {note}
      </p>
    </div>
  );
}
