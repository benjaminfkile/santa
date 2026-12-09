// docs/site.md section 9. Leaderboard: one row per `snapshot.cookieTypes`
// entry; the icon, then the name with the count in parentheses after it.
// The icon is 40 px from 641 px up and 32 px below, the section card's
// breakpoint. `panel` collapses to five, `full` shows all and a bar.

import { useState } from "react";
import type { CSSProperties } from "react";
import type { SectionComponent } from "../../registry";
import type { CookieType, IconRef, LiveObject, Snapshot } from "../../../contracts";
import { Inline } from "../../inline/Inline";
import { Icon } from "../../primitives/Icon";
import { useSnapshotEvent } from "../../blocks/useSnapshotEvent";
import { useStore } from "../../../store/useStore";
import { formatCount } from "../../../lib/number";
import { copy } from "../../../copy/copy";
import { useMediaQuery } from "../../../lib/useMediaQuery";
import * as styles from "./Leaderboard.module.css";

type LeaderboardData = {
  heading?: string | null;
  variant?: "panel" | "full";
  emptyText?: string | null;
};

export type RankedCookieType = CookieType & { count: number };

export function rankCookieTypes(
  cookieTypes: NonNullable<Snapshot["cookieTypes"]>,
  tally: NonNullable<LiveObject["cookieTally"]>,
): RankedCookieType[] {
  return cookieTypes
    .map((t) => ({ ...t, count: tally[String(t.id)] ?? 0 }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const sortA = a.sort ?? 0;
      const sortB = b.sort ?? 0;
      if (sortA !== sortB) return sortA - sortB;
      return (a.id ?? 0) - (b.id ?? 0);
    });
}

// Ties (docs/site.md section 9). Over rows already in `rankCookieTypes`
// order, where equal counts are always next to each other: equal counts
// share one rank and the next rank skips (1, 1, 1, 4). `place` says where
// the row sits in its run of equal counts, so each view can draw its share
// of the bracket that joins the run: `solo` (not tied), then `first`,
// `middle`, and `last`. `span` is how many rows of the run start at this
// row, counting only rows the view shows; a view cut short (the panel
// variant's top five) passes how many it shows. A type with no cookies is
// unranked: no rank shown, never tied, never the leader, so a new event's
// row of zeros reads as nothing yet rather than a four-way tie for 1st.
export type TiePlace = "solo" | "first" | "middle" | "last";
export type RankTie = { rank: number; ranked: boolean; tied: boolean; place: TiePlace; span: number };

export function tiesOf(ranked: readonly { count: number }[], shown: number = ranked.length): RankTie[] {
  const out: RankTie[] = [];
  let start = 0;
  while (start < ranked.length) {
    let end = start;
    while (end + 1 < ranked.length && ranked[end + 1].count === ranked[start].count) end += 1;
    const hasCookies = ranked[start].count > 0;
    const size = hasCookies ? end - start + 1 : 1;
    for (let i = start; i <= end; i += 1) {
      const place: TiePlace = size === 1 ? "solo" : i === start ? "first" : i === end ? "last" : "middle";
      const span = size === 1 ? 1 : Math.max(1, Math.min(end, shown - 1) - i + 1);
      out.push({ rank: start + 1, ranked: hasCookies, tied: size > 1, place, span });
    }
    start = end + 1;
  }
  return out;
}

const PANEL_LIMIT = 5;
const WIDE_QUERY = "(min-width: 641px)";
const ICON_WIDE = 40;
const ICON_NARROW = 32;

export const Leaderboard: SectionComponent = ({ data, bundle }) => {
  const d = (data ?? {}) as LeaderboardData;
  const variant = d.variant ?? "panel";
  const emptyText = d.emptyText ?? null;
  const event = useSnapshotEvent();
  const cookieTypes = useStore((s) => s.snapshot?.cookieTypes ?? null);
  const tally = useStore((s) => s.live?.cookieTally ?? {});
  const [expanded, setExpanded] = useState(false);
  const iconSize = useMediaQuery(WIDE_QUERY, true) ? ICON_WIDE : ICON_NARROW;

  if (cookieTypes === null) return null;
  if (cookieTypes.length === 0) {
    if (emptyText) {
      return (
        <div className={`${styles.leaderboard} ${styles.leaderboardEmpty}`}>
          {d.heading ? (
            <h2 className={styles.leaderboardHeading}>
              <Inline text={d.heading} bundle={bundle} event={event} />
            </h2>
          ) : null}
          <p className={styles.leaderboardEmptyText}>
            <Inline text={emptyText} bundle={bundle} event={event} />
          </p>
        </div>
      );
    }
    return null;
  }

  const ranked = rankCookieTypes(cookieTypes, tally);
  const max = ranked.reduce((m, r) => Math.max(m, r.count), 0);
  const visible =
    variant === "panel" && !expanded ? ranked.slice(0, PANEL_LIMIT) : ranked;
  const ties = tiesOf(ranked, visible.length);

  const variantClass = variant === "full" ? styles.leaderboardFull : styles.leaderboardPanel;

  return (
    <div className={`${styles.leaderboard} ${variantClass}`} data-variant={variant}>
      {d.heading ? (
        <h2 className={styles.leaderboardHeading}>
          <Inline text={d.heading} bundle={bundle} event={event} />
        </h2>
      ) : null}
      <ol className={styles.leaderboardList}>
        {visible.map((row, i) => {
          const tie = ties[i];
          // A run the panel cuts off keeps its bracket open at the bottom.
          const cut = i === visible.length - 1 && (tie.place === "first" || tie.place === "middle");
          return (
          <li
            key={row.id}
            className={`${styles.leaderboardRow}${tie.ranked && tie.rank === 1 ? " " + styles.leaderboardLeader : ""}`}
            data-count={row.count}
            data-tie={tie.place}
          >
            <span
              className={styles.leaderboardRank}
              data-testid="leaderboard-rank"
              style={{ "--tie-span": tie.span } as CSSProperties}
            >
              {tie.ranked ? (
                <span
                  className={
                    tie.place === "solo" || tie.place === "first" ? styles.leaderboardRankNum : styles.visuallyHidden
                  }
                >
                  {tie.rank}
                </span>
              ) : null}
            </span>
            <span
              key={`${tie.place}${cut ? "-cut" : ""}`}
              className={styles.tieBracket}
              data-tie={tie.place}
              data-cut={cut ? "" : undefined}
              aria-hidden
            />
            {row.icon && typeof row.icon.id === "string" &&
             (row.icon.source === "library" || row.icon.source === "media") ? (
              <span className={styles.leaderboardIcon} aria-hidden>
                <Icon
                  icon={{ source: row.icon.source, id: row.icon.id } as IconRef}
                  bundle={bundle}
                  alt=""
                  decorative
                  size={iconSize}
                />
              </span>
            ) : (
              <span className={`${styles.leaderboardIcon} ${styles.leaderboardIconPlaceholder}`} aria-hidden />
            )}
            <span className={styles.leaderboardText}>
              <span className={styles.leaderboardName}>
                {row.name}
                {tie.tied ? <span className={styles.visuallyHidden}>, {copy.cookies.tiedFor(tie.rank)}</span> : null}
              </span>
              <span className={styles.leaderboardCount} data-testid="leaderboard-count">
                ({formatCount(row.count)})
              </span>
            </span>
            {variant === "full" ? (
              <span
                className={styles.leaderboardBar}
                aria-hidden
                style={{
                  width: max > 0 ? `${(row.count / max) * 100}%` : "0",
                }}
              />
            ) : null}
          </li>
          );
        })}
      </ol>
      {variant === "panel" && ranked.length > PANEL_LIMIT ? (
        <button
          type="button"
          className={styles.leaderboardToggle}
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Collapse" : "Expand"}
        </button>
      ) : null}
    </div>
  );
};
