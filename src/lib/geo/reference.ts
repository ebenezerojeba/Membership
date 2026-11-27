/**
 * Geographic reference data for Lagos State.
 *
 * - LGAs: the 20 constitutionally recognised Local Government Areas. The
 *   two-digit codes are the ones embedded in APC member IDs (APC 24 LL WW NNNNNN),
 *   verified against every row of the register (100% consistent).
 * - Wards: the 245 registration areas observed in the register (see lagos-wards.json).
 * - LCDAs: the 37 Local Council Development Areas. They are seeded as
 *   "pending verification": an administrator must confirm the list and
 *   each parent LGA before they appear on public pages. The membership
 *   register has no LCDA column, so no member is ever assigned to an LCDA.
 */
import wardsDoc from "@/data/lagos-wards.json";

export type LgaRef = {
  code: string;
  name: string; // canonical upper-case name as used in the register
  displayName: string;
  slug: string;
  aliases: string[];
};

export const LAGOS_STATE = { code: "24", name: "LAGOS", displayName: "Lagos" } as const;

export const LGAS: LgaRef[] = [
  { code: "01", name: "AGEGE", displayName: "Agege", slug: "agege", aliases: [] },
  { code: "02", name: "AJEROMI/IFELODUN", displayName: "Ajeromi-Ifelodun", slug: "ajeromi-ifelodun", aliases: ["AJEROMI IFELODUN", "AJEROMI-IFELODUN"] },
  { code: "03", name: "ALIMOSHO", displayName: "Alimosho", slug: "alimosho", aliases: [] },
  { code: "04", name: "AMUWO-ODOFIN", displayName: "Amuwo-Odofin", slug: "amuwo-odofin", aliases: ["AMUWO ODOFIN"] },
  { code: "05", name: "APAPA", displayName: "Apapa", slug: "apapa", aliases: [] },
  { code: "06", name: "BADAGRY", displayName: "Badagry", slug: "badagry", aliases: [] },
  { code: "07", name: "EPE", displayName: "Epe", slug: "epe", aliases: [] },
  { code: "08", name: "ETI-OSA", displayName: "Eti-Osa", slug: "eti-osa", aliases: ["ETI OSA", "ETIOSA"] },
  { code: "09", name: "IBEJU/LEKKI", displayName: "Ibeju-Lekki", slug: "ibeju-lekki", aliases: ["IBEJU LEKKI", "IBEJU-LEKKI"] },
  { code: "10", name: "IFAKO-IJAYE", displayName: "Ifako-Ijaiye", slug: "ifako-ijaiye", aliases: ["IFAKO IJAYE", "IFAKO/IJAYE", "IFAKO-IJAIYE", "IFAKO IJAIYE"] },
  { code: "11", name: "IKEJA", displayName: "Ikeja", slug: "ikeja", aliases: [] },
  { code: "12", name: "IKORODU", displayName: "Ikorodu", slug: "ikorodu", aliases: [] },
  { code: "13", name: "KOSOFE", displayName: "Kosofe", slug: "kosofe", aliases: [] },
  { code: "14", name: "LAGOS ISLAND", displayName: "Lagos Island", slug: "lagos-island", aliases: [] },
  { code: "15", name: "LAGOS MAINLAND", displayName: "Lagos Mainland", slug: "lagos-mainland", aliases: [] },
  { code: "16", name: "MUSHIN", displayName: "Mushin", slug: "mushin", aliases: [] },
  { code: "17", name: "OJO", displayName: "Ojo", slug: "ojo", aliases: [] },
  { code: "18", name: "OSHODI/ISOLO", displayName: "Oshodi-Isolo", slug: "oshodi-isolo", aliases: ["OSHODI ISOLO", "OSHODI-ISOLO"] },
  { code: "19", name: "SOMOLU", displayName: "Somolu", slug: "somolu", aliases: ["SHOMOLU"] },
  { code: "20", name: "SURULERE", displayName: "Surulere", slug: "surulere", aliases: [] },
];

export type WardRef = { code: string; name: string };
export const WARDS_BY_LGA: Record<string, WardRef[]> = (wardsDoc as { lgas: Record<string, WardRef[]> }).lgas;
export const WARD_SOURCE_NOTE = (wardsDoc as { source: string }).source;

export type LcdaSeed = { name: string; slug: string; parentLga: string };

/**
 * Seed list — status "pending_verification" until an administrator confirms
 * it in Admin → Geographic Explorer → Reference data.
 */
export const LCDA_SEED: LcdaSeed[] = [
  ["Orile Agege", "AGEGE"],
  ["Ifelodun", "AJEROMI/IFELODUN"],
  ["Agbado/Oke-Odo", "ALIMOSHO"],
  ["Ayobo/Ipaja", "ALIMOSHO"],
  ["Egbe/Idimu", "ALIMOSHO"],
  ["Igando/Ikotun", "ALIMOSHO"],
  ["Mosan/Okunola", "ALIMOSHO"],
  ["Oriade", "AMUWO-ODOFIN"],
  ["Apapa-Iganmu", "APAPA"],
  ["Badagry West", "BADAGRY"],
  ["Olorunda", "BADAGRY"],
  ["Eredo", "EPE"],
  ["Ikosi-Ejinrin", "EPE"],
  ["Eti-Osa East", "ETI-OSA"],
  ["Iru/Victoria Island", "ETI-OSA"],
  ["Ikoyi/Obalende", "ETI-OSA"],
  ["Lekki", "IBEJU/LEKKI"],
  ["Ojokoro", "IFAKO-IJAYE"],
  ["Ojodu", "IKEJA"],
  ["Onigbongbo", "IKEJA"],
  ["Igbogbo/Baiyeku", "IKORODU"],
  ["Ijede", "IKORODU"],
  ["Ikorodu North", "IKORODU"],
  ["Ikorodu West", "IKORODU"],
  ["Imota", "IKORODU"],
  ["Agboyi/Ketu", "KOSOFE"],
  ["Ikosi-Isheri", "KOSOFE"],
  ["Lagos Island East", "LAGOS ISLAND"],
  ["Yaba", "LAGOS MAINLAND"],
  ["Odi-Olowo/Ojuwoye", "MUSHIN"],
  ["Iba", "OJO"],
  ["Oto-Awori", "OJO"],
  ["Ejigbo", "OSHODI/ISOLO"],
  ["Isolo", "OSHODI/ISOLO"],
  ["Bariga", "SOMOLU"],
  ["Coker-Aguda", "SURULERE"],
  ["Itire-Ikate", "SURULERE"],
].map(([name, parentLga]) => ({ name, parentLga, slug: slugify(name) }));

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const lgaIndex = new Map<string, LgaRef>();
for (const l of LGAS) {
  for (const key of [l.name, ...l.aliases]) lgaIndex.set(normKey(key), l);
}

function normKey(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

export function findLga(input: string | null | undefined): LgaRef | undefined {
  if (!input) return undefined;
  return lgaIndex.get(normKey(input));
}

export function lgaBySlug(slug: string): LgaRef | undefined {
  return LGAS.find((l) => l.slug === slug);
}

export function lgaByCode(code: string): LgaRef | undefined {
  return LGAS.find((l) => l.code === code);
}

const wardIndex = new Map<string, WardRef>();
for (const [lga, wards] of Object.entries(WARDS_BY_LGA)) {
  for (const w of wards) wardIndex.set(`${lga}|${normKey(w.name)}`, w);
}

export function findWard(lga: string, ward: string): WardRef | undefined {
  return wardIndex.get(`${lga}|${normKey(ward)}`);
}

export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[\s/(\-.])([a-z])/g, (_, p, c) => p + c.toUpperCase())
    .replace(/\b(Ii|Iii|Iv)\b/g, (m) => m.toUpperCase());
}
