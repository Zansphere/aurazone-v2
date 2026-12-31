const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Stops the seed from wiping a real database.
 * - Never runs with NODE_ENV=production or on a database on another machine.
 * - A local database that already has users (a server's own database is "local" too)
 *   is only wiped when SEED_CONFIRM_WIPE is set to that database's name.
 */
export function assertSafeToSeed(env: NodeJS.ProcessEnv, existingUsers: number): void {
  if (env.NODE_ENV === 'production') {
    throw new Error('Seed refused: NODE_ENV is production.');
  }

  let url: URL;
  try {
    url = new URL(env.DATABASE_URL ?? '');
  } catch {
    throw new Error('Seed refused: DATABASE_URL is missing or not a valid address.');
  }

  // "?host=" overrides the host in the address
  const hosts = [url.hostname, ...url.searchParams.getAll('host')];
  if (!hosts.every((host) => LOCAL_HOSTS.includes(host))) {
    throw new Error('Seed refused: the database is not on this machine.');
  }

  const dbName = decodeURIComponent(url.pathname.slice(1));
  if (existingUsers > 0 && env.SEED_CONFIRM_WIPE !== dbName) {
    throw new Error(
      `Seed refused: database "${dbName}" already has ${existingUsers} users, and seeding deletes everything. ` +
        `If this is your own development database, set SEED_CONFIRM_WIPE=${dbName} and run it again.`
    );
  }
}
