import { db } from "./src/db";
import { settings } from "./src/db/schema";
import { eq } from "drizzle-orm";

async function run() {
  const all = await db.select().from(settings);
  console.log("Current settings:", all);

  // Try upsert
  await db
    .insert(settings)
    .values({ id: 1, recordCalls: false, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: settings.id,
      set: { recordCalls: false, updatedAt: new Date() },
    });

  const allAfter = await db.select().from(settings);
  console.log("Settings after upsert:", allAfter);
}

run().catch(console.error);
