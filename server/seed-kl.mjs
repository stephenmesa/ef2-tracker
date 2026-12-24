import 'dotenv/config';
import {
  closePool,
  createKlEntry,
  createMedalEntry,
  createSrEntry,
  deleteAllKlEntriesForUser,
  deleteAllMedalEntriesForUser,
  deleteAllSrEntriesForUser,
  getLatestKnownDiscordUserId,
  isDatabaseConfigured,
} from './db.mjs';

const SAMPLE_KL = [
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

// c = 10^9, d = 10^12, e = 10^15
const SAMPLE_SR_MPM = [
  { daysAgo: 28, mpm: 12.4e9, note: 'Baseline SR' },
  { daysAgo: 25, mpm: 18.7e9, note: 'Updated revive team' },
  { daysAgo: 22, mpm: 29.5e9, note: null },
  { daysAgo: 19, mpm: 54.2e9, note: 'Speedrun after KL 98' },
  { daysAgo: 16, mpm: 96.0e9, note: 'New pet 5-star' },
  { daysAgo: 13, mpm: 185e9, note: 'Artifact set bonus' },
  { daysAgo: 10, mpm: 410e9, note: null },
  { daysAgo: 8, mpm: 1.15e12, note: 'Crossed 1d MPM' },
  { daysAgo: 5, mpm: 3.40e12, note: 'Medal buff event' },
  { daysAgo: 3, mpm: 11.8e12, note: 'Core T3 push' },
  { daysAgo: 1, mpm: 36.5e12, note: 'Clean SR run' },
  { daysAgo: 0, mpm: 84.6e12, note: 'Current SR MPM' },
];

const SAMPLE_MEDALS = [
  { daysAgo: 28, totalMedals: 340e9, note: 'Starting total' },
  { daysAgo: 25, totalMedals: 520e9, note: null },
  { daysAgo: 22, totalMedals: 890e9, note: 'Weekend revives' },
  { daysAgo: 19, totalMedals: 1.65e12, note: 'Double medal event' },
  { daysAgo: 16, totalMedals: 3.20e12, note: null },
  { daysAgo: 13, totalMedals: 6.80e12, note: '2x SR cycles' },
  { daysAgo: 10, totalMedals: 14.5e12, note: null },
  { daysAgo: 8, totalMedals: 38.0e12, note: 'Guild raid + SR' },
  { daysAgo: 5, totalMedals: 112e12, note: 'Event push' },
  { daysAgo: 3, totalMedals: 365e12, note: null },
  { daysAgo: 1, totalMedals: 1.18e15, note: 'Crossed 1e medals' },
  { daysAgo: 0, totalMedals: 2.85e15, note: 'Latest total' },
];

async function main() {
  if (!isDatabaseConfigured()) {
    console.error('Error: DATABASE_URL is not configured in .env.');
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const clearFirst = args.includes('--clear');
  const onlyArg = args.find((a) => a.startsWith('--only='))?.split('=')[1];
  const userIdArg = args.find((a) => !a.startsWith('--'));

  let discordUserId = userIdArg || process.env.SEED_DISCORD_USER_ID?.trim() || '';
  if (!discordUserId) {
    discordUserId = (await getLatestKnownDiscordUserId()) || '';
  }

  if (!discordUserId) {
    console.error(
      'Usage: npm run seed -- <DISCORD_USER_ID> [--clear] [--only=kl|sr|medals]\n' +
        'Tip: Log 1 entry in the app first, or copy your Discord User ID (Developer Mode -> Copy User ID).'
    );
    await closePool();
    process.exit(1);
  }

  const seedKl = !onlyArg || onlyArg === 'kl';
  const seedSr = !onlyArg || onlyArg === 'sr';
  const seedMedals = !onlyArg || onlyArg === 'medals';

  if (clearFirst) {
    if (seedKl) {
      const removed = await deleteAllKlEntriesForUser(discordUserId);
      console.log(`Cleared ${removed} KL entries.`);
    }
    if (seedSr) {
      const removed = await deleteAllSrEntriesForUser(discordUserId);
      console.log(`Cleared ${removed} SR entries.`);
    }
    if (seedMedals) {
      const removed = await deleteAllMedalEntriesForUser(discordUserId);
      console.log(`Cleared ${removed} Total Medals entries.`);
    }
  }

  const now = Date.now();
  const toIso = (daysAgo) =>
    new Date(now - daysAgo * 24 * 60 * 60 * 1000).toISOString();

  if (seedKl) {
    for (const item of SAMPLE_KL) {
      await createKlEntry({
        discordUserId,
        knightLevel: item.kl,
        note: item.note,
        recordedAt: toIso(item.daysAgo),
      });
    }
    console.log(`Inserted ${SAMPLE_KL.length} KL entries (KL 88 -> KL 124).`);
  }

  if (seedSr) {
    for (const item of SAMPLE_SR_MPM) {
      await createSrEntry({
        discordUserId,
        mpm: item.mpm,
        note: item.note,
        recordedAt: toIso(item.daysAgo),
      });
    }
    console.log(`Inserted ${SAMPLE_SR_MPM.length} SR MPM entries (12.4c -> 84.6d).`);
  }

  if (seedMedals) {
    for (const item of SAMPLE_MEDALS) {
      await createMedalEntry({
        discordUserId,
        totalMedals: item.totalMedals,
        note: item.note,
        recordedAt: toIso(item.daysAgo),
      });
    }
    console.log(`Inserted ${SAMPLE_MEDALS.length} Total Medals entries (340c -> 2.85e).`);
  }

  await closePool();
}

main().catch(async (err) => {
  console.error('Failed to seed historical entries:', err);
  await closePool();
  process.exit(1);
});
