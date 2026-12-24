import 'dotenv/config';
import {
  closePool,
  createKlEntry,
  deleteAllKlEntriesForUser,
  getLatestKnownDiscordUserId,
  isDatabaseConfigured,
} from './db.mjs';

const SAMPLE_PROGRESSION = [
  { daysAgo: 28, kl: 88, note: 'Started tracking KL' },
  { daysAgo: 25, kl: 91, note: 'Spirit Rest push' },
  { daysAgo: 22, kl: 94, note: null },
  { daysAgo: 19, kl: 98, note: 'Double medal event' },
  { daysAgo: 16, kl: 101, note: 'Unlocked new pet' },
  { daysAgo: 13, kl: 105, note: 'Artifact trans boost' },
  { daysAgo: 10, kl: 108, note: null },
  { daysAgo: 8, kl: 111, note: 'Weekend SR run' },
  { daysAgo: 5, kl: 115, note: 'Guild raid rewards' },
  { daysAgo: 3, kl: 118, note: 'Core unit T3' },
  { daysAgo: 1, kl: 121, note: 'Morning push' },
  { daysAgo: 0, kl: 124, note: 'Latest snapshot' },
];

async function main() {
  if (!isDatabaseConfigured()) {
    console.error('Error: DATABASE_URL is not configured in .env.');
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const clearFirst = args.includes('--clear');
  const userIdArg = args.find((a) => !a.startsWith('--'));

  let discordUserId = userIdArg || process.env.SEED_DISCORD_USER_ID?.trim() || '';
  if (!discordUserId) {
    discordUserId = (await getLatestKnownDiscordUserId()) || '';
  }

  if (!discordUserId) {
    console.error(
      'Usage: npm run seed:kl -- <DISCORD_USER_ID> [--clear]\n' +
        'Tip: Log 1 entry in the app first, or copy your Discord User ID (Developer Mode -> Copy User ID).'
    );
    await closePool();
    process.exit(1);
  }

  if (clearFirst) {
    const removed = await deleteAllKlEntriesForUser(discordUserId);
    console.log(`Cleared ${removed} existing KL entries for user ${discordUserId}.`);
  }

  const now = Date.now();
  let inserted = 0;

  for (const item of SAMPLE_PROGRESSION) {
    const recordedAt = new Date(now - item.daysAgo * 24 * 60 * 60 * 1000).toISOString();
    await createKlEntry({
      discordUserId,
      knightLevel: item.kl,
      note: item.note,
      recordedAt,
    });
    inserted += 1;
  }

  console.log(
    `Inserted ${inserted} historical KL entries (KL 88 -> KL 124) for Discord user ${discordUserId}.`
  );
  await closePool();
}

main().catch(async (err) => {
  console.error('Failed to seed KL entries:', err);
  await closePool();
  process.exit(1);
});
