import { ExternalLink, Play } from "lucide-react";
import type { SampleClip } from "@/lib/api";
import { formatShortDate, humanize } from "@/lib/utils";

/**
 * Approved example clips. No platform embed is configured, so each clip shows a
 * still poster and opens the source post on its platform when activated.
 * Views are the latest verified snapshot, with its date.
 */
export function SampleClips({ clips, campaignTitle }: { clips: SampleClip[]; campaignTitle: string }) {
  if (clips.length === 0) return null;
  return (
    <ul className="clip-row" aria-label={`Approved clips for ${campaignTitle}`}>
      {clips.map((clip) => (
        <li key={clip.id}>
          <a className="clip" href={clip.url} target="_blank" rel="noreferrer">
            <span className="clip-poster">
              {clip.posterUrl ? <img src={clip.posterUrl} alt="" loading="lazy" decoding="async" /> : null}
              <span className="clip-play" aria-hidden>
                <Play size={18} />
              </span>
            </span>
            <span className="clip-meta">
              <strong>{clip.creator}</strong>
              <span>
                {clip.verifiedViews
                  ? `${Number(clip.verifiedViews).toLocaleString("en-IN")} verified views`
                  : "Views not verified yet"}
              </span>
              {clip.observedAt ? <span>as of {formatShortDate(clip.observedAt)}</span> : null}
              <span className="clip-source">
                Watch on {humanize(clip.platform)} <ExternalLink aria-hidden size={12} />
                <span className="sr-only">(opens in a new tab)</span>
              </span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
