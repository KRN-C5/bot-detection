"use client";

import { useEffect, useState } from "react";
import { Bookmark } from "lucide-react";
import { Tip } from "./os/tooltip";
import { load, store } from "@/lib/brief-storage";

/** Saves the campaign to this device. A filled bookmark is the saved state. */
export function SaveBrief({ slug, title }: { slug: string; title: string }) {
  const href = "/campaigns/" + encodeURIComponent(slug);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setSaved(load("saved").some((entry) => entry.href === href));
    store("recent", [{ title, href }, ...load("recent").filter((entry) => entry.href !== href)]);
  }, [href, title]);
  const toggle = () => {
    const entries = load("saved").filter((entry) => entry.href !== href);
    if (store("saved", saved ? entries : [{ title, href }, ...entries])) {
      setSaved(!saved);
      setError("");
    } else setError("Device storage is unavailable.");
  };
  return (
    <>
      <Tip label={error || (saved ? "Saved on this device" : "Save for later")}>
        <button type="button" className="save-brief" aria-pressed={saved} aria-label={saved ? "Remove from saved" : "Save campaign"} onClick={toggle}>
          <Bookmark size={14} aria-hidden fill={saved ? "currentColor" : "none"} />
          {saved ? "Saved" : "Save"}
        </button>
      </Tip>
      <span role="status" className="sr-only">
        {error}
      </span>
    </>
  );
}
