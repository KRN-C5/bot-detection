/**
 * Demonstration catalog: 200 fictional campaigns with brands, creators, joins,
 * submissions, verified view histories and reference resources.
 *
 * - Deterministic: a fixed-seed generator, so every run produces the same catalog.
 * - Idempotent: called from scripts/seed.ts after the database is cleared.
 * - Honest: every campaign is `isDemo`, every account uses the reserved `.test` domain,
 *   budgets are funded through the sandbox payment adapter, and no payout round,
 *   notification or outbox event is created here.
 */
import { prisma, refreshTrending, type Prisma, type SocialPlatform, type ContentType } from "@clipx/database";
import { postFunding } from "@clipx/financial-engine";
import { demoEngagementRows } from "./demo-engagement";

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** mulberry32: small, fast, reproducible. */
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

const random = generator(20261202);
const int = (min: number, max: number) => Math.floor(random() * (max - min + 1)) + min;
const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
const chance = (probability: number) => random() < probability;
function sample<T>(list: readonly T[], count: number): T[] {
  const pool = [...list];
  const out: T[] = [];
  while (out.length < count && pool.length > 0) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!);
  return out;
}
const pad = (value: number, width = 4) => String(value).padStart(width, "0");
const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

interface Vertical {
  category: string;
  specialties: string[];
  brands: string[];
  /** Title templates. `{n}` becomes a small edition number. */
  titles: string[];
  subjects: string[];
  contentTypes: ContentType[];
  /** Rate per 1,000 views in paise: [min, max]. */
  rate: [number, number];
  /** Reward budget in rupees: [min, max]. */
  budget: [number, number];
  requirements: string[];
}

const VERTICALS: Vertical[] = [
  {
    category: "Fashion",
    specialties: ["Fashion", "Lifestyle"],
    brands: ["Nocturne Supply", "Kora Atelier", "Indigo Loom", "Marrow & Thread"],
    titles: ["{subject} Fit Check", "Drop {n}: {subject}", "Seven Days of {subject}", "{subject}, Styled Three Ways", "The {subject} Edit"],
    subjects: ["Monsoon Layers", "Handloom Denim", "Festive Kurtas", "Street Cargo", "Linen Co-ords", "Vintage Sneakers", "Block Print Shirts"],
    contentTypes: ["UGC", "CLIPPING", "SPONSORED_ORIGINAL"],
    rate: [9_000, 18_000],
    budget: [80_000, 450_000],
    requirements: ["Vertical 9:16, 20 to 45 seconds", "Show the garment tag once", "Natural light, no heavy filters"],
  },
  {
    category: "Technology",
    specialties: ["Tech", "Productivity"],
    brands: ["Halcyon Labs", "Voltline", "Quanta Audio", "Northpeak Devices"],
    titles: ["{subject} in 30 Seconds", "Unboxing the {subject}", "One Week With {subject}", "{subject}: Honest Take", "Desk Setup ft. {subject}"],
    subjects: ["Arc Earbuds", "Fold Keyboard", "Pocket Projector", "65W Travel Charger", "Smart Ring", "Mesh Router", "E-ink Tablet"],
    contentTypes: ["UGC", "SPONSORED_ORIGINAL", "CLIPPING"],
    rate: [12_000, 24_000],
    budget: [100_000, 600_000],
    requirements: ["Show the product in use, not only the box", "State one thing you would change", "No benchmark claims without the source on screen"],
  },
  {
    category: "Gaming",
    specialties: ["Gaming", "Entertainment"],
    brands: ["Pixel Forge", "Ember Arcade", "Riftline Studios", "Kite & Dagger"],
    titles: ["{subject} Clutch Moments", "{subject} Speedrun Clips", "First Hour of {subject}", "{subject} Fails and Wins", "Best of {subject} Ranked"],
    subjects: ["Hollow Tide", "Neon Drift", "Skyforge Arena", "Tiny Kingdoms", "Ashfall Tactics", "Gully Cricket 26", "Drift Bazaar"],
    contentTypes: ["CLIPPING", "UGC"],
    rate: [6_000, 14_000],
    budget: [60_000, 400_000],
    requirements: ["Gameplay footage only, 15 to 60 seconds", "Game audio audible", "No spoilers past chapter two"],
  },
  {
    category: "Entertainment",
    specialties: ["Entertainment", "Culture"],
    brands: ["Second Reel", "Marigold Pictures", "Loud Hours", "Open Mic Co."],
    titles: ["{subject} Best Bits", "{subject} Reaction Cuts", "Scenes From {subject}", "{subject} Behind the Mic", "{subject} in One Minute"],
    subjects: ["The Late Local", "Chai Break Podcast", "Midnight Standup", "Platform No. 9", "The Long Weekend", "Indie Sessions", "Small Town Big Dreams"],
    contentTypes: ["CLIPPING", "SOUND_PROMOTION"],
    rate: [5_000, 12_000],
    budget: [50_000, 350_000],
    requirements: ["Use the supplied footage only", "Keep the watermark visible", "Credit the show in the caption"],
  },
  {
    category: "Fitness",
    specialties: ["Fitness", "Lifestyle"],
    brands: ["Northstar Athletics", "Stride Foundry", "Kettle & Rope", "Daybreak Run Club"],
    titles: ["The {subject} Challenge", "{subject} Before Work", "30 Days of {subject}", "{subject} With No Equipment", "My {subject} Routine"],
    subjects: ["5AM Mobility", "Skipping Rope", "Couch to 5K", "Desk Stretch", "Kettlebell Basics", "Hill Sprints", "Yoga Flow"],
    contentTypes: ["UGC", "SPONSORED_ORIGINAL"],
    rate: [8_000, 16_000],
    budget: [70_000, 380_000],
    requirements: ["Real training footage, no stock clips", "No medical or weight-loss claims", "No before and after transformations"],
  },
  {
    category: "Lifestyle",
    specialties: ["Lifestyle", "Home"],
    brands: ["Slow Sunday", "Terracotta Home", "Paper Lantern", "Quiet Hours"],
    titles: ["A {subject} Reset", "{subject} on a Budget", "My {subject} Corner", "{subject}, Sunday Edition", "Small Space {subject}"],
    subjects: ["Balcony Garden", "Reading Nook", "Morning Journal", "Desk Refresh", "Rental Makeover", "Candle Shelf", "Monsoon Evening"],
    contentTypes: ["UGC", "SLIDESHOW"],
    rate: [7_000, 15_000],
    budget: [60_000, 300_000],
    requirements: ["Calm pacing, no fast cuts", "Product visible for at least three seconds", "Original audio or the campaign sound"],
  },
  {
    category: "Food",
    specialties: ["Food & drink"],
    brands: ["Brew & Co.", "Tamarind Table", "Gully Kitchen", "Saffron Cart"],
    titles: ["{subject} in Five Steps", "{subject} Taste Test", "Street Style {subject}", "{subject} at Home", "Rating Every {subject}"],
    subjects: ["Cold Brew", "Masala Chai", "Kathi Rolls", "Millet Dosa", "Filter Coffee", "Mango Lassi", "Chilli Oil"],
    contentTypes: ["UGC", "CLIPPING", "SPONSORED_ORIGINAL"],
    rate: [7_000, 14_000],
    budget: [50_000, 320_000],
    requirements: ["Show the pack or cup clearly once", "No health claims", "Sound on: we want the sizzle"],
  },
  {
    category: "Automotive",
    specialties: ["Automotive", "Travel"],
    brands: ["Torque House", "Redline Garage", "Ghat Riders", "Axle & Oak"],
    titles: ["{subject} Walkaround", "{subject} on the Ghats", "Weekend With the {subject}", "{subject} POV Ride", "Detailing the {subject}"],
    subjects: ["Riva 160", "Trail Helmet", "Dashcam Pro", "City EV", "Touring Jacket", "Alloy Kit", "Ceramic Coat"],
    contentTypes: ["UGC", "SPONSORED_ORIGINAL"],
    rate: [11_000, 22_000],
    budget: [120_000, 600_000],
    requirements: ["Helmet and seat belt on screen at all times", "No public-road stunts or speed runs", "Number plates blurred"],
  },
  {
    category: "Finance",
    specialties: ["Finance", "Education"],
    brands: ["Ledgerly", "Paisa Path", "Tally Trail", "Kosh Money"],
    titles: ["{subject} Explained", "My First {subject}", "{subject} Mistakes I Made", "{subject} in 45 Seconds", "A Freelancer's {subject}"],
    subjects: ["Salary Budget", "Emergency Fund", "UPI Autopay", "Tax Folder", "Invoice Habit", "SIP Diary", "Rent Split"],
    contentTypes: ["UGC", "SPONSORED_ORIGINAL"],
    rate: [14_000, 26_000],
    budget: [150_000, 700_000],
    requirements: ["No return promises or stock tips", "Add the disclaimer line in the caption", "Speak from your own experience"],
  },
  {
    category: "Education",
    specialties: ["Education", "Productivity"],
    brands: ["Chalk & Wire", "Lumen Academy", "Quizlane", "Margin Notes"],
    titles: ["Learn {subject} Fast", "{subject} Study With Me", "{subject} in One Reel", "{subject}: What I Wish I Knew", "{subject} Revision Hacks"],
    subjects: ["Spoken English", "Excel Shortcuts", "Class 10 Maths", "Python Basics", "Mock Interviews", "Speed Reading", "Mind Maps"],
    contentTypes: ["UGC", "SLIDESHOW"],
    rate: [8_000, 16_000],
    budget: [60_000, 350_000],
    requirements: ["One clear takeaway per clip", "Text on screen for the key point", "No exam result guarantees"],
  },
  {
    category: "Consumer products",
    specialties: ["Beauty", "Lifestyle"],
    brands: ["Glow Theory", "Dew Collective", "Clay & Co.", "Everyday Ritual"],
    titles: ["The {subject} Routine", "{subject} Honest Review", "Empties: {subject}", "{subject} for Humid Days", "{subject} First Impressions"],
    subjects: ["Gel Sunscreen", "Rice Water Toner", "Hair Serum", "Lip Tint", "Body Wash", "Night Balm", "Scalp Scrub"],
    contentTypes: ["UGC", "SPONSORED_ORIGINAL", "CLIPPING"],
    rate: [9_000, 18_000],
    budget: [80_000, 420_000],
    requirements: ["Product in the first three seconds", "Bare-skin shots unfiltered", "No cure or treatment claims"],
  },
  {
    category: "Travel",
    specialties: ["Travel", "Lifestyle"],
    brands: ["Second Window", "Hill Station Co.", "Lowtide Stays", "Rail & Route"],
    titles: ["48 Hours in {subject}", "{subject} on ₹3,000", "Hidden {subject}", "{subject} by Train", "{subject} Packing List"],
    subjects: ["Coorg", "Spiti", "Pondicherry", "Meghalaya", "Hampi", "Udaipur", "Varkala"],
    contentTypes: ["UGC", "SLIDESHOW", "SPONSORED_ORIGINAL"],
    rate: [9_000, 18_000],
    budget: [90_000, 480_000],
    requirements: ["Your own footage only", "Name the stay or route on screen", "No drone shots in restricted zones"],
  },
  {
    category: "Digital products",
    specialties: ["Tech", "Productivity"],
    brands: ["Tabstack", "Framekit", "Notewell", "Sidecar Apps"],
    titles: ["{subject} Workflow", "I Tried {subject} for a Week", "{subject} Tips Nobody Shares", "{subject} for Creators", "Build It With {subject}"],
    subjects: ["Notion Planner", "Caption Templates", "Budget Sheet", "Preset Pack", "Invoice App", "Habit Tracker", "Thumbnail Kit"],
    contentTypes: ["UGC", "LOGO_PLACEMENT", "SPONSORED_ORIGINAL"],
    rate: [10_000, 20_000],
    budget: [70_000, 400_000],
    requirements: ["Screen recording at readable size", "Show one real use case", "Link sticker or pinned comment with the code"],
  },
];

const PLATFORM_SETS: SocialPlatform[][] = [
  ["INSTAGRAM", "YOUTUBE"],
  ["INSTAGRAM", "YOUTUBE", "TIKTOK"],
  ["INSTAGRAM"],
  ["YOUTUBE"],
  ["INSTAGRAM", "FACEBOOK"],
  ["INSTAGRAM", "YOUTUBE", "FACEBOOK"],
  ["INSTAGRAM", "YOUTUBE", "TIKTOK", "FACEBOOK"],
  ["YOUTUBE", "TIKTOK"],
];

const FIRST = ["Aanya", "Vihaan", "Ishita", "Arjun", "Diya", "Kabir", "Saanvi", "Reyansh", "Myra", "Aditya", "Kiara", "Vivaan", "Anika", "Dhruv", "Tara", "Nikhil", "Zoya", "Rohan", "Mira", "Ayaan", "Naina", "Dev", "Pooja", "Sameer", "Leela", "Karan", "Ria", "Farhan", "Sana", "Yash"];
const LAST = ["Menon", "Kapoor", "Reddy", "Bose", "Shetty", "Gill", "Pillai", "Joshi", "Khan", "Verma", "Nambiar", "Chopra", "Dutta", "Rao", "Sethi", "Bhatt"];
const HANDLE_TAIL = ["cuts", "frames", "edits", "reels", "clips", "makes", "shoots", "daily", "films", "studio"];

const PLATFORM_URL: Record<SocialPlatform, (id: string) => string> = {
  YOUTUBE: (id) => `https://www.youtube.com/shorts/${id}`,
  INSTAGRAM: (id) => `https://www.instagram.com/reel/${id}/`,
  TIKTOK: (id) => `https://www.tiktok.com/@zeskdemo/video/${id}`,
  FACEBOOK: (id) => `https://www.facebook.com/reel/${id}`,
  X: (id) => `https://x.com/zeskdemo/status/${id}`,
};

const RESOURCE_TEMPLATES: Array<{ kind: string; label: string; description: string; url: (key: string) => string; membersOnly: boolean }> = [
  { kind: "BRIEF", label: "Creative brief", description: "Tone, hooks and what to avoid", url: (key) => `https://www.notion.so/zesk-demo/brief-${key}`, membersOnly: false },
  { kind: "DRIVE", label: "Footage and b-roll", description: "Raw clips cleared for use", url: (key) => `https://drive.google.com/drive/folders/zesk-demo-${key}`, membersOnly: true },
  { kind: "LOGO", label: "Logos and end card", description: "PNG and SVG, light and dark", url: (key) => `https://www.dropbox.com/sh/zesk-demo-${key}/logos`, membersOnly: true },
  { kind: "GUIDELINES", label: "Content guidelines", description: "Do, don't and disclosure wording", url: (key) => `https://www.notion.so/zesk-demo/guidelines-${key}`, membersOnly: false },
  { kind: "VIDEO", label: "Reference video", description: "The pacing we like", url: (key) => `https://www.youtube.com/watch?v=zeskdemo${key.slice(-4)}`, membersOnly: false },
  { kind: "BRAND_ASSETS", label: "Brand kit", description: "Fonts, colours and product shots", url: (key) => `https://drive.google.com/drive/folders/zesk-demo-kit-${key}`, membersOnly: true },
];

/** A plausible S-curve of cumulative views, as fractions of the final figure. */
function growthCurve(points: number): number[] {
  const steepness = 0.9 + random() * 1.6;
  const midpoint = 0.25 + random() * 0.3;
  const raw = Array.from({ length: points }, (_, index) => 1 / (1 + Math.exp(-steepness * 6 * (index / (points - 1) - midpoint))));
  const first = raw[0]!;
  const last = raw[points - 1]!;
  return raw.map((value) => (value - first * 0.6) / (last - first * 0.6));
}

async function chunked<T>(rows: T[], size: number, write: (batch: T[]) => Promise<unknown>) {
  for (let index = 0; index < rows.length; index += size) await write(rows.slice(index, index + size));
}

export async function seedCatalog(input: { adminId: string; passwordHash: string; now: Date; total?: number }): Promise<{ campaigns: number; creators: number; submissions: number }> {
  const { adminId, passwordHash, now } = input;
  const total = input.total ?? 200;

  /* ---------------------------------------------------------------- brands */
  const organizations: Prisma.OrganizationCreateManyInput[] = [];
  const brands: Prisma.OrganizationBrandCreateManyInput[] = [];
  const brandIndex = new Map<string, { orgId: string; brandId: string }>();
  let brandNumber = 0;
  for (const vertical of VERTICALS) {
    for (const name of vertical.brands) {
      brandNumber += 1;
      const orgId = `org_demo_brand_${pad(brandNumber)}`;
      const brandId = `brd_demo_${pad(brandNumber)}`;
      organizations.push({ id: orgId, type: "BRAND", name, slug: `demo-${slug(name)}-${pad(brandNumber)}` });
      brands.push({ id: brandId, organizationId: orgId, name, slug: `demo-${slug(name)}-${pad(brandNumber)}`, verifiedAt: now });
      brandIndex.set(`${vertical.category}:${name}`, { orgId, brandId });
    }
  }
  await prisma.organization.createMany({ data: organizations });
  await prisma.organizationBrand.createMany({ data: brands });

  /* -------------------------------------------------------------- creators */
  const CREATOR_COUNT = 72;
  const creators: Array<{ id: string; niche: string[]; platforms: SocialPlatform[]; skill: number }> = [];
  const users: Prisma.UserCreateManyInput[] = [];
  const profiles: Prisma.UserProfileCreateManyInput[] = [];
  const creatorProfiles: Prisma.CreatorProfileCreateManyInput[] = [];
  const socials: Prisma.SocialAccountCreateManyInput[] = [];
  const roles: Prisma.UserRoleCreateManyInput[] = [];
  const usedHandles = new Set<string>();
  for (let index = 1; index <= CREATOR_COUNT; index += 1) {
    const id = `usr_demo_creator_${pad(index)}`;
    const first = FIRST[(index * 7) % FIRST.length]!;
    const last = LAST[(index * 5) % LAST.length]!;
    let handle = `${first.toLowerCase()}${pick(HANDLE_TAIL)}`;
    while (usedHandles.has(handle)) handle = `${handle}${int(2, 99)}`;
    usedHandles.add(handle);
    const verticals = sample(VERTICALS, int(1, 3));
    const niche = [...new Set(verticals.flatMap((vertical) => vertical.specialties))].slice(0, 3);
    const platforms = sample<SocialPlatform>(["INSTAGRAM", "YOUTUBE", "TIKTOK", "FACEBOOK"], int(1, 3));
    creators.push({ id, niche, platforms, skill: 0.25 + random() * random() * 3 });
    users.push({ id, email: `demo.creator${index}@clipx.test`, passwordHash, emailVerifiedAt: now, createdAt: new Date(now.getTime() - int(4, 240) * DAY) });
    profiles.push({ userId: id, displayName: `${first} ${last}`, countryCode: "IN" });
    creatorProfiles.push({
      userId: id,
      username: handle,
      bio: `${niche.join(", ")} clips. Fictional demo profile.`,
      niche,
      languages: chance(0.6) ? ["Hindi", "English"] : ["English"],
      experienceLevel: chance(0.3) ? "ESTABLISHED" : "RISING",
      // Roughly one in seven keeps their name off leaderboards, to exercise the anonymous path.
      leaderboardOptIn: !chance(0.14),
    });
    roles.push({ id: `uro_demo_creator_${pad(index)}`, userId: id, roleId: "rol_creator" });
    for (const platform of platforms) {
      socials.push({
        id: `soc_demo_${pad(index)}_${platform.toLowerCase()}`,
        userId: id,
        platform,
        externalAccountId: `demo_${platform.toLowerCase()}_${pad(index)}`,
        handle: `@${handle}`,
        ownershipVerifiedAt: now,
      });
    }
  }
  await prisma.user.createMany({ data: users });
  await prisma.userProfile.createMany({ data: profiles });
  await prisma.creatorProfile.createMany({ data: creatorProfiles });
  await prisma.userRole.createMany({ data: roles });
  await prisma.socialAccount.createMany({ data: socials });

  /* ------------------------------------------------------------- campaigns */
  const campaignRows: Prisma.CampaignCreateManyInput[] = [];
  const ruleRows: Prisma.CampaignRuleVersionCreateManyInput[] = [];
  const assetRows: Prisma.CampaignAssetCreateManyInput[] = [];
  const memberRows: Prisma.CampaignMemberCreateManyInput[] = [];
  const submissionRows: Prisma.SubmissionCreateManyInput[] = [];
  const reviewRows: Prisma.SubmissionReviewCreateManyInput[] = [];
  const snapshotRows: Prisma.SubmissionMetricSnapshotCreateManyInput[] = [];
  const funding: Array<{ id: string; orgId: string; budgetMinor: bigint; publishedAt: Date }> = [];
  const usedTitles = new Set<string>();
  let submissionNumber = 0;

  for (let index = 1; index <= total; index += 1) {
    const vertical = VERTICALS[(index - 1) % VERTICALS.length]!;
    const brandName = vertical.brands[Math.floor((index - 1) / VERTICALS.length) % vertical.brands.length]!;
    const { orgId, brandId } = brandIndex.get(`${vertical.category}:${brandName}`)!;
    let title = "";
    for (let attempt = 0; attempt < 30 && (!title || usedTitles.has(title)); attempt += 1) {
      title = pick(vertical.titles).replace("{subject}", pick(vertical.subjects)).replace("{n}", pad(int(2, 19), 3));
    }
    if (usedTitles.has(title)) title = `${title} ${pad(index, 3)}`;
    usedTitles.add(title);

    const id = `cmp_demo_${pad(index)}`;
    const ruleVersionId = `crv_demo_${pad(index)}`;
    const platforms = pick(PLATFORM_SETS);
    const contentType = pick(vertical.contentTypes);
    const rateMinor = Math.round(int(vertical.rate[0], vertical.rate[1]) / 500) * 500;
    const budgetMinor = BigInt(Math.round(int(vertical.budget[0], vertical.budget[1]) / 5_000) * 5_000) * 100n;
    const minimumViews = pick([500, 1_000, 1_000, 2_000, 2_500, 5_000]);
    const capMinor = BigInt(Math.round((rateMinor * int(40, 140)) / 10_000) * 10_000);
    // A hot campaign gets most of its activity inside the last week; that is what trending measures.
    const heat = index % 11 === 0 ? 3 : index % 5 === 0 ? 2 : index % 3 === 0 ? 1 : 0;
    const publishedDaysAgo = heat >= 2 ? int(2, 12) : int(1, 44);
    const endsInDays = index % 9 === 0 ? int(1, 6) : int(8, 46);
    const publishedAt = new Date(now.getTime() - publishedDaysAgo * DAY - int(0, 20) * HOUR);
    const key = pad(index);

    campaignRows.push({
      id,
      organizationId: orgId,
      brandId,
      title,
      slug: `${slug(title)}-${slug(brandName)}-${key}`,
      description: `${brandName} is looking for ${contentType === "CLIPPING" ? "tight clips cut from supplied footage" : "original short videos"} about ${title.toLowerCase()}. Keep it honest and specific: one idea per video, a clear first three seconds, and the product or show named once. Fictional demonstration campaign.`,
      contentType,
      rewardModel: "CPM",
      visibility: index % 17 === 0 ? "APPLICATION" : "PUBLIC",
      status: "APPROVED",
      rewardBudgetMinor: budgetMinor,
      startsAt: publishedAt,
      endsAt: new Date(now.getTime() + endsInDays * DAY),
      approvedAt: publishedAt,
      isDemo: true,
      category: vertical.category,
      specialties: vertical.specialties,
      contentRequirements: vertical.requirements,
      featuredAt: index % 23 === 0 ? new Date(now.getTime() - int(1, 5) * DAY) : null,
      featuredRank: index % 23 === 0 ? Math.floor(index / 23) : null,
      createdAt: new Date(publishedAt.getTime() - DAY),
    });
    ruleRows.push({
      id: ruleVersionId,
      campaignId: id,
      versionNumber: 1,
      createdBy: adminId,
      platforms,
      rules: {
        type: "CPM",
        ratePerThousandMinor: String(rateMinor),
        perSubmissionCapMinor: capMinor.toString(),
        perCreatorCapMinor: null,
        minimumEligibleViews: minimumViews,
        trackingPeriodDays: 30,
        requiredHashtags: [`#${brandName.replace(/[^A-Za-z]/g, "")}`, "#ZeskPartner"],
        requiredMentions: [`@${slug(brandName).replace(/-/g, "")}`],
      },
    });
    funding.push({ id, orgId, budgetMinor, publishedAt });

    for (const [order, template] of sample(RESOURCE_TEMPLATES, int(2, 5)).entries()) {
      assetRows.push({
        id: `ast_demo_${key}_${order}`,
        campaignId: id,
        kind: template.kind,
        url: template.url(key),
        label: template.label,
        description: template.description,
        membersOnly: template.membersOnly,
        sortOrder: order,
        createdBy: adminId,
      });
    }

    /* Members: creators whose niche or platforms fit are far more likely to join. */
    const fitting = creators.filter(
      (creator) => creator.niche.some((niche) => vertical.specialties.includes(niche)) || creator.platforms.some((platform) => platforms.includes(platform)),
    );
    const memberCount = Math.min(fitting.length, heat === 3 ? int(18, 34) : heat === 2 ? int(10, 22) : heat === 1 ? int(4, 12) : int(0, 7));
    const members = sample(fitting, memberCount);
    for (const [order, creator] of members.entries()) {
      const recent = heat >= 2 ? chance(0.7) : chance(0.2);
      const joinedDaysAgo = Math.min(publishedDaysAgo, recent ? random() * 6.5 : 7 + random() * 30);
      memberRows.push({
        id: `cmm_demo_${key}_${pad(order, 2)}`,
        campaignId: id,
        creatorId: creator.id,
        ruleVersionId,
        joinedAt: new Date(now.getTime() - joinedDaysAgo * DAY),
      });

      if (!chance(0.62)) continue;
      const posts = chance(0.18) ? 2 : 1;
      for (let post = 0; post < posts; post += 1) {
        const usable = creator.platforms.filter((platform) => platforms.includes(platform));
        const platform = usable.length > 0 ? pick(usable) : pick(platforms);
        submissionNumber += 1;
        const submissionId = `sub_demo_${pad(submissionNumber, 5)}`;
        const externalId = `zeskdemo${pad(submissionNumber, 6)}`;
        const submittedAt = new Date(now.getTime() - Math.max(0.2, joinedDaysAgo - 0.3 - random() * 2) * DAY);
        const roll = random();
        const state = roll < 0.74 ? "APPROVED" : roll < 0.86 ? "PENDING_REVIEW" : roll < 0.93 ? "VERIFICATION_REQUIRED" : "REJECTED";
        const verified = state !== "VERIFICATION_REQUIRED";
        submissionRows.push({
          id: submissionId,
          campaignId: id,
          campaignRuleVersionId: ruleVersionId,
          creatorId: creator.id,
          socialAccountId: socials.find((account) => account.userId === creator.id && account.platform === platform)?.id ?? null,
          platform,
          canonicalUrl: PLATFORM_URL[platform](externalId),
          externalContentId: externalId,
          caption: `${title}. #ZeskPartner`,
          publishedAt: submittedAt,
          submittedAt,
          reviewStatus: state,
          verificationStatus: verified ? "VERIFIED" : "PENDING",
          verificationSource: "MANUAL",
          trackingStartsAt: verified ? submittedAt : null,
          trackingEndsAt: verified ? new Date(submittedAt.getTime() + 30 * DAY) : null,
          version: state === "APPROVED" || state === "REJECTED" ? 2 : 1,
        });
        if (state === "APPROVED" || state === "REJECTED") {
          reviewRows.push({
            id: `rev_demo_${pad(submissionNumber, 5)}`,
            submissionId,
            reviewerId: adminId,
            decision: state === "APPROVED" ? "APPROVE" : "REJECT",
            reasonCode: state === "REJECTED" ? "REQUIREMENTS_NOT_MET" : null,
            note: state === "REJECTED" ? "Required hashtag missing from the caption." : null,
            expectedVersion: 1,
            createdAt: new Date(Math.min(now.getTime() - HOUR, submittedAt.getTime() + int(3, 40) * HOUR)),
          });
        }
        if (!verified) continue;
        // Verified views: a recorded reading per day or two, never below the previous reading.
        const platformLift = platform === "INSTAGRAM" ? 1.25 : platform === "YOUTUBE" ? 1 : platform === "TIKTOK" ? 0.9 : 0.6;
        const finalViews = Math.round(minimumViews * (0.4 + creator.skill * (4 + random() * 22)) * platformLift * (1 + heat * 0.35));
        const ageDays = (now.getTime() - submittedAt.getTime()) / DAY;
        const readings = Math.max(2, Math.min(9, Math.ceil(ageDays / 1.5) + 1));
        const curve = growthCurve(readings);
        let previous = 0;
        for (let reading = 0; reading < readings; reading += 1) {
          const observedAt = new Date(submittedAt.getTime() + ((reading + 0.4) / readings) * Math.max(0.5, ageDays) * DAY);
          if (observedAt.getTime() > now.getTime()) break;
          const value = Math.max(previous, Math.round(finalViews * Math.max(0.02, curve[reading]!)));
          previous = value;
          snapshotRows.push({
            id: `snp_demo_${pad(submissionNumber, 5)}_${reading}`,
            submissionId,
            metricName: "views",
            metricValue: BigInt(value),
            metricDefinitionVersion: "views-v1",
            observedAt,
            providerSource: "manual",
            retrievalStatus: "OK",
            verificationSource: "MANUAL",
            rawEvidenceRef: `demo://evidence/${submissionId}/${reading}`,
          });
        }
      }
    }
  }

  await chunked(campaignRows, 100, (batch) => prisma.campaign.createMany({ data: batch }));
  await chunked(ruleRows, 100, (batch) => prisma.campaignRuleVersion.createMany({ data: batch }));
  await prisma.$executeRaw`UPDATE campaigns SET "activeRuleVersionId" = replace(id, 'cmp_demo_', 'crv_demo_') WHERE id LIKE 'cmp_demo_%'`;
  await chunked(assetRows, 500, (batch) => prisma.campaignAsset.createMany({ data: batch }));

  /* Funding goes through the same ledger posting a real payment uses, so every journal balances. */
  for (const item of funding) {
    const brandFee = (item.budgetMinor * 1_000n) / 10_000n;
    const suffix = item.id.replace("cmp_", "");
    const quote = await prisma.paymentQuote.create({
      data: {
        id: `quo_${suffix}`,
        organizationId: item.orgId,
        campaignId: item.id,
        rewardBudgetMinor: item.budgetMinor,
        brandFeeMinor: brandFee,
        totalMinor: item.budgetMinor + brandFee,
        expiresAt: new Date(now.getTime() + 7 * DAY),
      },
    });
    const order = await prisma.paymentOrder.create({
      data: {
        id: `pay_${suffix}`,
        organizationId: item.orgId,
        campaignId: item.id,
        quoteId: quote.id,
        provider: "sandbox",
        providerOrderId: `sandbox_${item.id}`,
        amountMinor: quote.totalMinor,
        currency: "INR",
        status: "CAPTURED",
        method: "SANDBOX",
        idempotencyKey: `seed-funding:${item.id}`,
        paidAt: item.publishedAt,
      },
    });
    await prisma.$transaction(async (tx) => {
      await postFunding({
        tx,
        createdBy: adminId,
        organizationId: item.orgId,
        campaignId: item.id,
        paymentId: order.id,
        rewardBudgetMinor: item.budgetMinor,
        brandFeeMinor: brandFee,
        totalMinor: quote.totalMinor,
      });
      await tx.campaign.update({ where: { id: item.id }, data: { status: "ACTIVE", publishedAt: item.publishedAt, version: { increment: 1 } } });
      await tx.campaignBudgetEvent.create({
        data: { id: `cbe_${suffix}`, campaignId: item.id, kind: "FUNDING", amountMinor: item.budgetMinor, referenceType: "PAYMENT_ORDER", referenceId: order.id },
      });
    });
  }

  await chunked(memberRows, 1000, (batch) => prisma.campaignMember.createMany({ data: batch }));
  await chunked(submissionRows, 1000, (batch) => prisma.submission.createMany({ data: batch }));
  await chunked(reviewRows, 1000, (batch) => prisma.submissionReview.createMany({ data: batch }));
  // Fictional engagement beside each demo views reading, with deliberate gaps (see demo-engagement.ts).
  const engagementRows = snapshotRows.flatMap((row) =>
    demoEngagementRows({ id: row.id, submissionId: row.submissionId, metricValue: BigInt(row.metricValue as bigint), observedAt: row.observedAt as Date, rawEvidenceRef: row.rawEvidenceRef ?? null }),
  );
  await chunked([...snapshotRows, ...engagementRows], 2000, (batch) => prisma.submissionMetricSnapshot.createMany({ data: batch }));

  await refreshTrending(now);
  return { campaigns: campaignRows.length, creators: creators.length, submissions: submissionRows.length };
}
