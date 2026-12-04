/**
 * Generated cover art for campaigns that have no uploaded image. Each cover is an
 * original flat poster: a two-colour ground, one accent, and a motif drawn for the
 * campaign's category. Deterministic from the slug, so a campaign always gets the
 * same poster and its alternate frames.
 */

type Palette = readonly [ground: string, ink: string, accent: string, soft: string];

const PALETTES: readonly Palette[] = [
  ["#E9E3D5", "#1C1B19", "#E5412D", "#CFC6B2"],
  ["#11292D", "#F2EDE3", "#F2B544", "#1D4046"],
  ["#F3C9BA", "#3A1C17", "#C8402F", "#E9AE9A"],
  ["#1E2022", "#F1EEE6", "#FF6B4A", "#34373A"],
  ["#DCE7D1", "#1E3A2B", "#EE8F2F", "#C2D4B3"],
  ["#F2E2AE", "#2A2118", "#2F6F62", "#E4CF8B"],
  ["#CAD9E6", "#14263A", "#E9573F", "#AFC4D6"],
  ["#2B1E1A", "#F5E9DC", "#D9A441", "#45312A"],
  ["#F4EFE6", "#22201C", "#1F7A6B", "#DDD4C3"],
  ["#E6402B", "#FFF4E6", "#1C1B19", "#C6311F"],
  ["#17352A", "#EFE9D8", "#F0703C", "#234A3B"],
  ["#F0D9C8", "#2B2320", "#3C6FB0", "#E0C1AA"],
];

function hash(input: string): number {
  let value = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function generator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const W = 800;
const H = 500;

type Motif = (random: () => number, palette: Palette) => string;
const n = (value: number) => Math.round(value * 10) / 10;

const MOTIFS: Record<string, Motif> = {
  fashion: (random, [, ink, accent, soft]) => {
    const stripes = Array.from({ length: 9 }, (_, index) => {
      const x = 60 + index * 84 + random() * 14;
      const width = 26 + random() * 30;
      return `<path d="M${n(x)} -20 C ${n(x + 60)} 160, ${n(x - 50)} 320, ${n(x + 30)} 540 L ${n(x + 30 + width)} 540 C ${n(x - 50 + width)} 320, ${n(x + 60 + width)} 160, ${n(x + width)} -20 Z" fill="${index % 3 === 0 ? accent : index % 2 ? soft : ink}" opacity="${index % 3 === 0 ? 1 : 0.9}"/>`;
    }).join("");
    return `${stripes}<circle cx="${n(520 + random() * 120)}" cy="${n(170 + random() * 120)}" r="46" fill="${ink}"/><circle cx="${n(520 + random() * 120)}" cy="${n(170 + random() * 120)}" r="9" fill="${accent}"/>`;
  },
  technology: (random, [, ink, accent, soft]) => {
    const dots = Array.from({ length: 60 }, (_, index) => `<circle cx="${40 + (index % 12) * 62}" cy="${60 + Math.floor(index / 12) * 92}" r="3.5" fill="${ink}" opacity="0.28"/>`).join("");
    const x = 250 + random() * 80;
    return `${dots}<rect x="${n(x)}" y="90" width="320" height="320" rx="72" fill="${soft}"/><rect x="${n(x + 40)}" y="130" width="240" height="240" rx="52" fill="${ink}"/><rect x="${n(x + 84)}" y="174" width="152" height="152" rx="34" fill="${accent}"/><circle cx="${n(x + 160)}" cy="250" r="26" fill="${ink}"/>`;
  },
  gaming: (random, [, ink, accent, soft]) => {
    const cells = Array.from({ length: 160 }, (_, index) => {
      const roll = random();
      if (roll > 0.42) return "";
      const fill = roll < 0.07 ? accent : roll < 0.24 ? ink : soft;
      return `<rect x="${(index % 16) * 50}" y="${Math.floor(index / 16) * 50}" width="50" height="50" fill="${fill}"/>`;
    }).join("");
    return `${cells}<g transform="translate(${n(300 + random() * 120)} 170)"><rect x="60" y="0" width="60" height="180" rx="10" fill="${ink}"/><rect x="0" y="60" width="180" height="60" rx="10" fill="${ink}"/><rect x="72" y="72" width="36" height="36" rx="6" fill="${accent}"/></g>`;
  },
  entertainment: (random, [, ink, accent, soft]) => {
    const x = 260 + random() * 280;
    const bokeh = Array.from({ length: 12 }, () => `<circle cx="${n(random() * W)}" cy="${n(random() * H)}" r="${n(14 + random() * 44)}" fill="${soft}" opacity="0.7"/>`).join("");
    return `${bokeh}<path d="M${n(x)} -30 L ${n(x - 260)} 540 L ${n(x + 260)} 540 Z" fill="${accent}" opacity="0.92"/><ellipse cx="${n(x)}" cy="455" rx="230" ry="38" fill="${ink}"/><circle cx="${n(x)}" cy="330" r="58" fill="${ink}"/><rect x="${n(x - 12)}" y="372" width="24" height="80" fill="${ink}"/>`;
  },
  fitness: (random, [, ink, accent, soft]) => {
    const lanes = Array.from({ length: 7 }, (_, index) => {
      const radius = 180 + index * 62;
      return `<circle cx="${n(120 + random() * 40)}" cy="620" r="${radius}" fill="none" stroke="${index === 3 ? accent : index % 2 ? ink : soft}" stroke-width="${index === 3 ? 34 : 22}"/>`;
    }).join("");
    return `${lanes}<circle cx="${n(560 + random() * 120)}" cy="${n(110 + random() * 60)}" r="54" fill="${accent}"/>`;
  },
  lifestyle: (random, [, ink, accent, soft]) => {
    const x = 180 + random() * 120;
    return `<rect x="0" y="380" width="${W}" height="120" fill="${soft}"/><path d="M${n(x)} 400 V 210 a 110 110 0 0 1 220 0 V 400 Z" fill="${ink}"/><path d="M${n(x + 40)} 400 V 220 a 70 70 0 0 1 140 0 V 400 Z" fill="${accent}"/><circle cx="${n(590 + random() * 80)}" cy="140" r="62" fill="${accent}"/><path d="M620 400 C 600 320, 640 280, 660 230 C 690 290, 700 340, 680 400 Z" fill="${ink}"/><path d="M660 400 C 690 340, 730 330, 760 300 C 760 350, 740 390, 700 400 Z" fill="${ink}" opacity="0.8"/>`;
  },
  food: (random, [, ink, accent, soft]) => {
    const x = 330 + random() * 160;
    const steam = [0, 1, 2].map((index) => `<path d="M${n(x - 70 + index * 70)} 150 c -26 -30 26 -44 0 -78 c -22 -28 22 -40 0 -66" fill="none" stroke="${ink}" stroke-width="12" stroke-linecap="round" opacity="0.55"/>`).join("");
    return `${steam}<circle cx="${n(x)}" cy="330" r="210" fill="${soft}"/><circle cx="${n(x)}" cy="330" r="160" fill="${ink}"/><circle cx="${n(x)}" cy="330" r="112" fill="${accent}"/><circle cx="${n(x - 30)}" cy="300" r="26" fill="${soft}"/><rect x="${n(x - 330)}" y="150" width="18" height="320" rx="9" fill="${ink}"/><rect x="${n(x - 300)}" y="150" width="18" height="320" rx="9" fill="${ink}"/>`;
  },
  automotive: (random, [, ink, accent, soft]) => {
    const vanish = 360 + random() * 80;
    const lines = Array.from({ length: 6 }, (_, index) => `<rect x="${n(vanish - 6 - index * 2.4)}" y="${150 + index * 62}" width="${n(12 + index * 4.8)}" height="${30 + index * 5}" fill="${accent}"/>`).join("");
    return `<rect x="0" y="0" width="${W}" height="150" fill="${soft}"/><circle cx="${n(600 + random() * 100)}" cy="110" r="56" fill="${accent}"/><path d="M${n(vanish - 30)} 150 L -160 540 L 960 540 L ${n(vanish + 30)} 150 Z" fill="${ink}"/>${lines}<path d="M0 150 L 160 96 L 290 150 Z M 520 150 L 660 80 L 800 150 Z" fill="${ink}" opacity="0.55"/>`;
  },
  finance: (random, [, ink, accent, soft]) => {
    const bars = Array.from({ length: 7 }, (_, index) => {
      const height = 70 + index * 44 + random() * 36;
      return `<rect x="${90 + index * 92}" y="${n(440 - height)}" width="64" height="${n(height)}" rx="10" fill="${index === 6 ? accent : index % 2 ? ink : soft}"/>`;
    }).join("");
    return `${bars}<path d="M110 330 L 300 250 L 420 290 L 690 110" fill="none" stroke="${ink}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle cx="690" cy="110" r="30" fill="${accent}"/><circle cx="690" cy="110" r="11" fill="${ink}"/>`;
  },
  education: (random, [, ink, accent, soft]) => {
    const books = Array.from({ length: 5 }, (_, index) => {
      const width = 300 + random() * 160;
      const x = 250 - random() * 80 + index * 14;
      return `<rect x="${n(x)}" y="${370 - index * 62}" width="${n(width)}" height="54" rx="8" fill="${index === 2 ? accent : index % 2 ? soft : ink}"/><rect x="${n(x + 26)}" y="${388 - index * 62}" width="${n(width * 0.22)}" height="6" rx="3" fill="${index % 2 ? ink : soft}" opacity="0.7"/>`;
    }).join("");
    return `${books}<path d="M${n(120 + random() * 40)} 150 l 70 -44 l 70 44 l -70 44 Z" fill="${accent}"/><rect x="0" y="424" width="${W}" height="76" fill="${ink}" opacity="0.12"/>`;
  },
  "consumer products": (random, [, ink, accent, soft]) => {
    const x = 300 + random() * 140;
    return `<circle cx="${n(x + 60)}" cy="270" r="220" fill="${soft}"/><rect x="${n(x + 26)}" y="70" width="68" height="60" rx="8" fill="${ink}"/><rect x="${n(x + 44)}" y="40" width="32" height="36" rx="6" fill="${accent}"/><path d="M${n(x)} 190 q 0 -60 60 -60 q 60 0 60 60 V 400 q 0 34 -34 34 H ${n(x + 34)} q -34 0 -34 -34 Z" fill="${ink}"/><rect x="${n(x + 22)}" y="240" width="76" height="110" rx="10" fill="${accent}"/><path d="M${n(x - 150)} 300 c 0 -40 34 -70 34 -70 s 34 30 34 70 a 34 34 0 0 1 -68 0 Z" fill="${accent}"/>`;
  },
  travel: (random, [, ink, accent, soft]) => {
    const sun = 180 + random() * 440;
    const hill = (y: number, amp: number, fill: string, opacity = 1) =>
      `<path d="M-20 ${y} C 140 ${y - amp}, 260 ${y + amp * 0.6}, 420 ${y - amp * 0.4} S 700 ${y - amp}, 820 ${y - amp * 0.2} V 520 H -20 Z" fill="${fill}" opacity="${opacity}"/>`;
    return `<circle cx="${n(sun)}" cy="190" r="96" fill="${accent}"/>${hill(300, 80, soft)}${hill(360, 60, ink, 0.55)}${hill(430, 44, ink)}`;
  },
  "digital products": (random, [, ink, accent, soft]) => {
    const x = 120 + random() * 80;
    const win = (dx: number, dy: number, w: number, h: number, fill: string, bar: string) =>
      `<rect x="${n(x + dx)}" y="${80 + dy}" width="${w}" height="${h}" rx="18" fill="${fill}"/><circle cx="${n(x + dx + 26)}" cy="${104 + dy}" r="6" fill="${bar}"/><circle cx="${n(x + dx + 46)}" cy="${104 + dy}" r="6" fill="${bar}" opacity="0.6"/><rect x="${n(x + dx + 24)}" y="${132 + dy}" width="${n(w * 0.5)}" height="10" rx="5" fill="${bar}" opacity="0.5"/><rect x="${n(x + dx + 24)}" y="${154 + dy}" width="${n(w * 0.32)}" height="10" rx="5" fill="${bar}" opacity="0.35"/>`;
    return `${win(0, 0, 380, 260, soft, ink)}${win(150, 90, 380, 260, ink, soft)}<rect x="${n(x + 174)}" y="290" width="150" height="110" rx="12" fill="${accent}"/>${win(330, 30, 200, 130, accent, ink)}`;
  },
};

const FALLBACK: Motif = (random, [, ink, accent, soft]) => {
  const shapes = Array.from({ length: 5 }, (_, index) => `<circle cx="${n(120 + index * 150 + random() * 40)}" cy="${n(160 + random() * 200)}" r="${n(50 + random() * 70)}" fill="${[ink, accent, soft][index % 3]}"/>`).join("");
  return shapes;
};

export function coverSvg(slug: string, category: string | null | undefined, variant = 0): string {
  const seed = hash(slug);
  const random = generator(seed + variant * 7919);
  const palette = PALETTES[(seed + variant * 5) % PALETTES.length]!;
  const motif = MOTIFS[(category ?? "").toLowerCase()] ?? FALLBACK;
  const body = motif(random, palette);
  // Flat shapes only: no filters, so a cover decodes in well under a millisecond and a grid of them stays cheap.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"><defs><clipPath id="c"><rect width="${W}" height="${H}"/></clipPath></defs><rect width="${W}" height="${H}" fill="${palette[0]}"/><g clip-path="url(#c)">${body}</g></svg>`;
}

/** The ground colour of a cover, used as the image placeholder and for the detail page tint. */
export function coverGround(slug: string, variant = 0): string {
  return PALETTES[(hash(slug) + variant * 5) % PALETTES.length]![0];
}
