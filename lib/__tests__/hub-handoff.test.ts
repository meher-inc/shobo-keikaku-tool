import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hubLocation, parseHubHandoff } from "../hub-handoff";

describe("parseHubHandoff", () => {
  it("送る側の選択肢にある値を読む", () => {
    expect(parseHubHandoff("?hub_a=1&hub_s=1&hub_r=nagoya&hub_src=x&hub_med=social&hub_cmp=launch&utm_source=todokede_jp"))
      .toEqual({ hub_a: "1", hub_s: "1", hub_r: "nagoya", hub_src: "x", hub_med: "social", hub_cmp: "launch" });
    expect(parseHubHandoff(`?hub_r=pref&hub_p=${encodeURIComponent("愛知県")}`)).toEqual({ hub_r: "pref", hub_p: "愛知県" });
  });
  it.each([
    "", "?hub_a=5", "?hub_a=01", "?hub_a=-1", "?hub_s=1", "?hub_r=kobe", "?hub_r=constructor", "?hub_r=zenkoku",
    `?hub_p=${encodeURIComponent("愛知県")}`, "?hub_src=a%40example.com", "?hub_src=09012345678",
    `?hub_cmp=${"a".repeat(41)}`, `?hub_med=${encodeURIComponent("検索")}`,
  ])("一覧にない値を捨てる: %s", (search) => expect(parseHubHandoff(search)).toEqual({}));
  it("状況は立場と組で確かめる", () => {
    for (const [a, count] of [5, 4, 4, 3, 0].entries()) {
      for (let s = 0; s < 6; s++) {
        expect(parseHubHandoff(`?hub_a=${a}&hub_s=${s}`)).toEqual(s < count ? { hub_a: `${a}`, hub_s: `${s}` } : { hub_a: `${a}` });
      }
    }
  });
  it("一覧にない都道府県と、都市に付いた都道府県を捨てる", () => {
    expect(parseHubHandoff(`?hub_r=pref&hub_p=${encodeURIComponent("東京都")}`)).toEqual({ hub_r: "pref" });
    expect(parseHubHandoff(`?hub_r=osaka&hub_p=${encodeURIComponent("愛知県")}`)).toEqual({ hub_r: "osaka" });
  });
});

describe("hubLocation", () => {
  it("都市は市区町村まで、東京と都道府県は都道府県までを返す", () => {
    expect(hubLocation({ hub_r: "nagoya" })).toEqual({ prefecture: "愛知県", city: "名古屋市" });
    expect(hubLocation({ hub_r: "tokyo" })).toEqual({ prefecture: "東京都", city: "" });
    expect(hubLocation({ hub_r: "pref", hub_p: "愛知県" })).toEqual({ prefecture: "愛知県", city: "" });
  });
  it("はっきり決まらないときは選ばない", () => {
    expect(hubLocation({})).toBeUndefined();
    expect(hubLocation({ hub_r: "pref" })).toBeUndefined();
    expect(hubLocation({ hub_r: "pref", hub_p: "東京都（稲城市・島しょ部）" })).toBeUndefined();
  });
});

describe("持ち回りと計測", () => {
  const session = new Map<string, string>();
  const local = new Map<string, string>();
  const storage = (map: Map<string, string>) => ({ getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) });
  let events: unknown[][];
  const open = async (search: string) => {
    vi.resetModules();
    vi.stubGlobal("window", { location: { href: `https://plan.todokede.jp/${search}`, search }, gtag: (...args: unknown[]) => { events.push(args); } });
    return { ...(await import("../hub-handoff")), ...(await import("../analytics-client")) };
  };
  const arrivals = () => events.filter((e) => e[1] === "hub_arrival");
  beforeEach(() => {
    session.clear(); local.clear(); events = [];
    vi.stubGlobal("sessionStorage", storage(session));
    vi.stubGlobal("localStorage", storage(local));
    vi.stubGlobal("document", { referrer: "" });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("次のページでも使え、後から来た値で上書きしない", async () => {
    expect((await open("?hub_r=nagoya")).hubHandoff()).toEqual({ hub_r: "nagoya" });
    expect((await open("")).hubHandoff()).toEqual({ hub_r: "nagoya" });
    expect((await open("?hub_r=osaka")).hubHandoff()).toEqual({ hub_r: "nagoya" });
  });
  it("値がないときは何も置かず、送らない", async () => {
    const page = await open("?utm_source=todokede_jp");
    page.trackHubArrival();
    expect(page.hubHandoff()).toEqual({});
    expect(session.size).toBe(0);
    expect(arrivals()).toHaveLength(0);
  });
  it("着いたときに1回だけ、記号と最初の流入元を送る", async () => {
    const search = `?hub_a=1&hub_s=1&hub_r=pref&hub_p=${encodeURIComponent("愛知県")}&hub_src=x`;
    const page = await open(search);
    page.trackHubArrival(); page.trackHubArrival();
    (await open(search)).trackHubArrival();
    expect(arrivals()).toHaveLength(1);
    expect(arrivals()[0][2]).toMatchObject({ send_to: "G-TF01DPKTPQ", hub_a: "1", hub_s: "1", hub_r: "pref", hub_src: "x" });
    expect(JSON.stringify(events)).not.toContain("愛知県");
    expect(JSON.stringify(events)).not.toContain(encodeURIComponent("愛知県"));
  });
  it("保存が使えなくても動く", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw Error(); }, setItem: () => { throw Error(); } });
    const page = await open("?hub_r=kyoto");
    page.trackHubArrival(); page.trackHubArrival();
    expect(page.hubHandoff()).toEqual({ hub_r: "kyoto" });
    expect(arrivals()).toHaveLength(1);
  });
});
