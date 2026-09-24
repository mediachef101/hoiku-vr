// 目の高さのプリセット（m）。身長の全国平均から目までの差を引いたおおよその値（目安）
export const EYE_PRESETS = [
  { id: 'crawl', name: '0歳（ハイハイ）', short: '0歳ハイハイ', eye: 0.35 },
  { id: 'age1', name: '1歳（歩き始め）', short: '1歳', eye: 0.65 },
  { id: 'age2', name: '2歳', short: '2歳', eye: 0.75 },
  { id: 'age3', name: '3歳', short: '3歳', eye: 0.85 },
  { id: 'age4', name: '4歳', short: '4歳', eye: 0.92 },
  { id: 'age5', name: '5歳', short: '5歳', eye: 1.0 },
  { id: 'sit', name: '保育者（床に座る）', short: '保育者 座り', eye: 0.8 },
  { id: 'stand', name: '保育者（立つ）', short: '保育者 立ち', eye: 1.5 },
];

export const EYE_MAP = Object.fromEntries(EYE_PRESETS.map(p => [p.id, p]));
