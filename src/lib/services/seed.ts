import mongoose from "mongoose";
import { GeographicReference, Role, SiteSettings } from "@/lib/models";
import { SYSTEM_ROLES } from "@/lib/auth/permissions";
import { LAGOS_STATE, LCDA_SEED, LGAS, WARDS_BY_LGA, WARD_SOURCE_NOTE, slugify } from "@/lib/geo/reference";

export async function seedReferenceData() {
  for (const r of SYSTEM_ROLES) {
    await Role.updateOne({ key: r.key }, { $set: { ...r, system: true } }, { upsert: true });
  }

  const geoOps: mongoose.AnyBulkWriteOperation[] = [];
  geoOps.push({
    updateOne: {
      filter: { type: "state", parentLga: "", slug: "lagos" },
      update: { $set: { code: LAGOS_STATE.code, name: LAGOS_STATE.name, displayName: LAGOS_STATE.displayName }, $setOnInsert: { verificationStatus: "verified", source: "Constitution of the Federal Republic of Nigeria" } },
      upsert: true,
    },
  });
  for (const l of LGAS) {
    geoOps.push({
      updateOne: {
        filter: { type: "lga", parentLga: "", slug: l.slug },
        update: {
          $set: { code: l.code, name: l.name, displayName: l.displayName },
          $setOnInsert: { verificationStatus: "verified", source: "Constitution of the Federal Republic of Nigeria (First Schedule, Part I); codes verified against member IDs" },
        },
        upsert: true,
      },
    });
    for (const w of WARDS_BY_LGA[l.name] ?? []) {
      geoOps.push({
        updateOne: {
          filter: { type: "ward", parentLga: l.name, slug: slugify(w.name) },
          update: { $set: { code: w.code, name: w.name }, $setOnInsert: { verificationStatus: "verified", source: WARD_SOURCE_NOTE } },
          upsert: true,
        },
      });
    }
  }
  for (const c of LCDA_SEED) {
    geoOps.push({
      updateOne: {
        filter: { type: "lcda", parentLga: c.parentLga, slug: c.slug },
        update: {
          $set: { name: c.name, displayName: c.name },
          $setOnInsert: {
            verificationStatus: "pending_verification",
            source: "Lagos State LCDA list (2003 creation of 37 LCDAs). Requires confirmation by the secretariat before publication.",
          },
        },
        upsert: true,
      },
    });
  }
  const geo = await GeographicReference.bulkWrite(geoOps, { ordered: false });
  await SiteSettings.updateOne({ key: "site" }, { $setOnInsert: { key: "site" } }, { upsert: true });
  return { roles: SYSTEM_ROLES.length, geoUpserted: geo.upsertedCount, geoTotal: geoOps.length };
}
