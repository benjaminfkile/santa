// docs/site.md section 22.1. Leaderboard.rankCookieTypes: zero fill; sort
// by count, then `sort`, then `id`; empty types renders nothing. The row
// reads the name then the count in parentheses; the icon is 40 px on a
// wide viewport and 32 px below 641 px.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { Leaderboard, rankCookieTypes, tiesOf } from "../../../../src/content/sections/Leaderboard/Leaderboard";
import { ordinal } from "../../../../src/copy/copy";
import { store } from "../../../../src/store/useStore";
import { initialStore } from "../../../../src/store/types";
import type { ContentBundle } from "../../../../src/store/types";
import type { Snapshot, LiveObject } from "../../../../src/contracts";

const bundle: ContentBundle = {
  content: null as unknown as ContentBundle["content"],
  media: {},
  icons: {},
};

beforeEach(() => {
  act(() => store.setState({ ...initialStore }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  act(() => store.setState({ ...initialStore }));
});

function setStore(patch: {
  cookieTypes?: Snapshot["cookieTypes"];
  cookieTally?: LiveObject["cookieTally"];
}) {
  const s = store.getState();
  const nextSnapshot: Snapshot = {
    ...(s.snapshot ?? { schemaVersion: 1, routeMap: null, routeMapConfig: null, routeView: { bbox: {}, map: null }, trackerThemes: [], cookieLimitPerPerson: 10, signUpsOpen: true, subscriptionsOpen: true }),
    cookieTypes: patch.cookieTypes,
  };
  const nextLive: LiveObject = {
    ...(s.live ?? { schemaVersion: 1, publishedAt: "" }),
    cookieTally: patch.cookieTally,
  };
  act(() =>
    store.setState({
      snapshot: nextSnapshot,
      live: nextLive,
    }),
  );
}

function mockWide(wide: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query === "(min-width: 641px)" ? wide : false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
}

describe("rankCookieTypes", () => {
  it("zero-fills counts for missing tally entries", () => {
    const ranked = rankCookieTypes(
      [
        { id: 1, name: "Chocolate", icon: null, sort: 10 },
        { id: 2, name: "Ginger", icon: null, sort: 20 },
      ],
      { "1": 5 },
    );
    expect(ranked.map((r) => [r.id, r.count])).toEqual([
      [1, 5],
      [2, 0],
    ]);
  });

  it("sorts by count desc, then sort asc, then id asc", () => {
    const ranked = rankCookieTypes(
      [
        { id: 5, name: "E", icon: null, sort: 30 },
        { id: 3, name: "C", icon: null, sort: 10 },
        { id: 4, name: "D", icon: null, sort: 20 },
        { id: 2, name: "B", icon: null, sort: 20 },
        { id: 1, name: "A", icon: null, sort: 10 },
      ],
      { "1": 10, "3": 10, "4": 5, "2": 5, "5": 0 },
    );
    expect(ranked.map((r) => r.id)).toEqual([1, 3, 2, 4, 5]);
  });

  it("returns an empty array for empty cookieTypes", () => {
    expect(rankCookieTypes([], {})).toEqual([]);
  });
});

describe("Leaderboard section", () => {
  it("renders nothing when cookieTypes is empty and there is no emptyText", () => {
    setStore({ cookieTypes: [], cookieTally: {} });
    const { container } = render(
      <Leaderboard data={{ variant: "full" }} items={[]} bundle={bundle} />,
    );
    expect(container.textContent).toBe("");
  });

  it("renders the empty text when cookieTypes is empty and emptyText is set", () => {
    setStore({ cookieTypes: [], cookieTally: {} });
    const { container } = render(
      <Leaderboard
        data={{ variant: "full", emptyText: "No cookies yet." }}
        items={[]}
        bundle={bundle}
      />,
    );
    expect(container.textContent).toContain("No cookies yet.");
  });

  it("renders rows with counts sorted by rankCookieTypes", () => {
    setStore({
      cookieTypes: [
        { id: 1, name: "Chocolate", icon: null, sort: 10 },
        { id: 2, name: "Ginger", icon: null, sort: 20 },
      ],
      cookieTally: { "1": 3, "2": 7 },
    });
    const { container } = render(
      <Leaderboard data={{ variant: "full" }} items={[]} bundle={bundle} />,
    );
    const rows = container.querySelectorAll("ol > li");
    expect(rows.length).toBe(2);
    expect(rows[0]?.textContent).toContain("Ginger");
    expect(rows[0]?.textContent).toContain("7");
    expect(rows[1]?.textContent).toContain("Chocolate");
    expect(rows[1]?.textContent).toContain("3");
  });

  it("exposes leaderboard-count on each row count cell", () => {
    setStore({
      cookieTypes: [
        { id: 1, name: "Chocolate", icon: null, sort: 10 },
        { id: 2, name: "Ginger", icon: null, sort: 20 },
      ],
      cookieTally: { "1": 3, "2": 7 },
    });
    const { getAllByTestId } = render(
      <Leaderboard data={{ variant: "full" }} items={[]} bundle={bundle} />,
    );
    const counts = getAllByTestId("leaderboard-count");
    expect(counts.map((n) => n.textContent?.trim())).toEqual(["(7)", "(3)"]);
  });

  it("formats the count in parentheses right after the name", () => {
    setStore({
      cookieTypes: [{ id: 1, name: "Chocolate chip", icon: null, sort: 10 }],
      cookieTally: { "1": 1204 },
    });
    const { getByTestId } = render(
      <Leaderboard data={{ variant: "panel" }} items={[]} bundle={bundle} />,
    );
    expect(getByTestId("leaderboard-count").textContent).toBe("(1.2k)");
    const name = getByTestId("leaderboard-count").previousElementSibling;
    expect(name?.textContent).toBe("Chocolate chip");
    expect(name?.nextElementSibling).toBe(getByTestId("leaderboard-count"));
  });

  it.each([
    [true, "40"],
    [false, "32"],
  ])("renders the icon for a wide viewport %s at %s px", (wide, px) => {
    mockWide(wide);
    setStore({
      cookieTypes: [{ id: 1, name: "Bell", icon: { source: "library", id: "bell" }, sort: 10 }],
      cookieTally: { "1": 2 },
    });
    const { container } = render(
      <Leaderboard data={{ variant: "panel" }} items={[]} bundle={bundle} />,
    );
    const svg = container.querySelector("ol > li svg");
    expect(svg?.getAttribute("width")).toBe(px);
    expect(svg?.getAttribute("height")).toBe(px);
  });

  it("full variant draws a bar per row scaled to the leader", () => {
    setStore({
      cookieTypes: [
        { id: 1, name: "Chocolate", icon: null, sort: 10 },
        { id: 2, name: "Ginger", icon: null, sort: 20 },
      ],
      cookieTally: { "1": 5, "2": 10 },
    });
    const { container } = render(
      <Leaderboard data={{ variant: "full" }} items={[]} bundle={bundle} />,
    );
    const bars = Array.from(container.querySelectorAll("ol > li > span[aria-hidden]"))
      .map((n) => (n as HTMLElement).style.width)
      .filter((w) => w !== "");
    expect(bars).toEqual(["100%", "50%"]);
  });

  it("panel variant caps to five rows until expanded", () => {
    const types = Array.from({ length: 8 }, (_, i) => ({
      id: i + 1,
      name: `Type ${i + 1}`,
      icon: null,
      sort: i,
    }));
    const tally: Record<string, number> = {};
    for (const t of types) tally[String(t.id)] = 10 - t.sort;
    setStore({ cookieTypes: types, cookieTally: tally });
    const { container } = render(
      <Leaderboard data={{ variant: "panel" }} items={[]} bundle={bundle} />,
    );
    expect(container.querySelectorAll("ol > li").length).toBe(5);
  });
});

describe("tiesOf", () => {
  const counts = (...n: number[]) => n.map((count) => ({ count }));

  it("gives equal counts one rank and skips the next (1, 1, 1, 4)", () => {
    const t = tiesOf(counts(147, 147, 147, 145));
    expect(t.map((x) => x.rank)).toEqual([1, 1, 1, 4]);
    expect(t.map((x) => x.place)).toEqual(["first", "middle", "last", "solo"]);
    expect(t.map((x) => x.tied)).toEqual([true, true, true, false]);
    expect(t[0].span).toBe(3);
    expect(t[3].span).toBe(1);
  });

  it("marks a tie in the middle of the order", () => {
    const t = tiesOf(counts(9, 4, 4, 1));
    expect(t.map((x) => x.rank)).toEqual([1, 2, 2, 4]);
    expect(t.map((x) => x.place)).toEqual(["solo", "first", "last", "solo"]);
  });

  it("leaves types with no cookies unranked and never tied", () => {
    const t = tiesOf(counts(5, 0, 0));
    expect(t.map((x) => x.ranked)).toEqual([true, false, false]);
    expect(t.map((x) => x.tied)).toEqual([false, false, false]);
    expect(t.map((x) => x.place)).toEqual(["solo", "solo", "solo"]);
    expect(tiesOf(counts(0, 0, 0, 0)).some((x) => x.ranked || x.tied)).toBe(false);
  });

  it("counts a run's span only over the rows shown", () => {
    const t = tiesOf(counts(9, 3, 3, 3), 3);
    expect(t[1].place).toBe("first");
    expect(t[1].span).toBe(2);
  });
});

describe("ordinal", () => {
  it("reads 1st, 2nd, 3rd, then th, with the teens", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th",
    ]);
  });
});

describe("Leaderboard section ties", () => {
  const FOUR: NonNullable<Snapshot["cookieTypes"]> = [
    { id: 1, name: "Chocolate chip", icon: null, sort: 10 },
    { id: 2, name: "Snickerdoodle", icon: null, sort: 20 },
    { id: 3, name: "Sugar", icon: null, sort: 30 },
    { id: 4, name: "Gingerbread", icon: null, sort: 40 },
  ];

  it("shares the rank across a tie, brackets the run, and says tied to a screen reader", () => {
    setStore({ cookieTypes: FOUR, cookieTally: { "1": 147, "2": 147, "3": 147, "4": 145 } });
    const { container, getAllByTestId } = render(
      <Leaderboard data={{ variant: "full" }} items={[]} bundle={bundle} />,
    );
    expect(getAllByTestId("leaderboard-rank").map((r) => r.textContent)).toEqual(["1", "1", "1", "4"]);
    const rows = Array.from(container.querySelectorAll("ol > li"));
    expect(rows.map((r) => r.getAttribute("data-tie"))).toEqual(["first", "middle", "last", "solo"]);
    expect(rows[0].textContent).toContain("tied for 1st");
    expect(rows[3].textContent).not.toContain("tied");
  });

  it("leaves the bracket open where the panel's top five cuts a run", () => {
    setStore({
      cookieTypes: [1, 2, 3, 4, 5, 6].map((id) => ({ id, name: `T${id}`, icon: null, sort: id })),
      cookieTally: { "1": 5, "2": 4, "3": 4, "4": 4, "5": 4, "6": 4 },
    });
    const { container } = render(<Leaderboard data={{ variant: "panel" }} items={[]} bundle={bundle} />);
    const brackets = Array.from(container.querySelectorAll("ol > li > span[data-tie]"));
    expect(brackets).toHaveLength(5);
    expect(brackets[4].getAttribute("data-tie")).toBe("middle");
    expect(brackets[4].hasAttribute("data-cut")).toBe(true);
    expect(brackets[3].hasAttribute("data-cut")).toBe(false);
  });

  it("shows no rank for a type with no cookies", () => {
    setStore({ cookieTypes: FOUR, cookieTally: { "1": 2 } });
    const { getAllByTestId } = render(<Leaderboard data={{ variant: "full" }} items={[]} bundle={bundle} />);
    expect(getAllByTestId("leaderboard-rank").map((r) => r.textContent)).toEqual(["1", "", "", ""]);
  });
});
