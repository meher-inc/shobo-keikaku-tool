import { campaignValue } from "./analytics-schema";

/**
 * 総合窓口（todokede.jp）が案内先の URL に付ける値を読む。
 * 番号と識別子の写し元：todokede-corporate の lib/todokede-hub.ts（ATTRIBUTES・SITUATIONS・CITIES・PREFECTURES）と
 * docs/product-flow/02_handoff-params.md（20261222 時点）。番号は並び順なので、送る側を変えるときはここも直す。
 */

// 添字が hub_a（立場）、値が hub_s（状況）の選択肢の数。
//   0 これから開業・改装・入居する：0 飲食店を開く／1 事務所・店舗に入居する／2 福祉施設を開所する／3 改装・用途の変更をする／4 その他
//   1 防火管理者・総務の担当：0 消防署から指摘を受けた／1 消防計画を作る・見直す／2 点検の報告の時期／3 その他
//   2 建物オーナー・管理会社：0 点検の報告の時期／1 テナントが入れ替わる／2 消防署から指摘を受けた／3 その他
//   3 内装・設備・不動産の業者：0 お客様が開業する／1 設備の工事をする／2 その他
//   4 よくわからない：状況は付かない
const SITUATION_COUNTS = [5, 4, 4, 3, 0];

// hub_r（場所）とフォームの所在地。tokyo は稲城市・島しょ部を除く東京都で、市区町村は決まらない。
const CITIES: Record<string, { prefecture: string; city: string }> = {
  tokyo: { prefecture: "東京都", city: "" },
  kyoto: { prefecture: "京都府", city: "京都市" },
  nagoya: { prefecture: "愛知県", city: "名古屋市" },
  osaka: { prefecture: "大阪府", city: "大阪市" },
  fukuoka: { prefecture: "福岡県", city: "福岡市" },
  sapporo: { prefecture: "北海道", city: "札幌市" },
};

const TOKYO_OUTSIDE_TFD = "東京都（稲城市・島しょ部）";
const PREFECTURES = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県",
  TOKYO_OUTSIDE_TFD, "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県",
  "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県", "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県",
  "愛媛県", "高知県", "福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県",
];

export type HubHandoff = Partial<Record<"hub_a" | "hub_s" | "hub_r" | "hub_p" | "hub_src" | "hub_med" | "hub_cmp", string>>;

/** 送る側の選択肢にある値だけを通す。 */
export function parseHubHandoff(search: string): HubHandoff {
  const query = new URLSearchParams(search);
  const hub: HubHandoff = {};
  const a = query.get("hub_a") ?? "";
  if (/^[0-4]$/.test(a)) {
    hub.hub_a = a;
    const s = query.get("hub_s") ?? "";
    if (/^\d$/.test(s) && Number(s) < SITUATION_COUNTS[Number(a)]) hub.hub_s = s;
  }
  const r = query.get("hub_r") ?? "";
  if (r === "pref" || Object.hasOwn(CITIES, r)) hub.hub_r = r;
  const p = query.get("hub_p") ?? "";
  if (r === "pref" && PREFECTURES.includes(p)) hub.hub_p = p;
  for (const key of ["hub_src", "hub_med", "hub_cmp"] as const) {
    const value = query.get(key) ?? "";
    // 40字までは送る側の決まり。campaignValue は utm と同じ基準（電話番号になりうる7桁以上の数字を落とす）。
    if (/^[\w.-]{1,40}$/.test(value) && campaignValue(value)) hub[key] = value;
  }
  return hub;
}

/** フォームの所在地の初期値。はっきり決まらないときは undefined。 */
export function hubLocation(hub: HubHandoff): { prefecture: string; city: string } | undefined {
  if (hub.hub_r && hub.hub_r !== "pref") return CITIES[hub.hub_r];
  // フォームは東京都をすべて東京消防庁と判定するため、管轄外の稲城市・島しょ部は選ばない。
  if (!hub.hub_p || hub.hub_p === TOKYO_OUTSIDE_TFD) return undefined;
  return { prefecture: hub.hub_p, city: "" };
}

const HUB_KEY = "todokede-plan-hub-v1";
let memoryHub: HubHandoff | undefined;

/** 最初に着いたときの値をタブの間だけ保持する。サーバーには送らない。 */
export function hubHandoff(): HubHandoff {
  if (typeof window === "undefined") return {};
  try {
    const saved = sessionStorage.getItem(HUB_KEY);
    if (saved) return parseHubHandoff(saved);
  } catch { /* no storage */ }
  if (memoryHub) return memoryHub;
  const hub = parseHubHandoff(window.location.search);
  if (Object.keys(hub).length === 0) return hub;
  memoryHub = hub;
  try { sessionStorage.setItem(HUB_KEY, new URLSearchParams(hub).toString()); } catch { /* no storage */ }
  return hub;
}
