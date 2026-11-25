// Runs addReceiver against a real database (D123). From server/, after
// `npm run build`, with MONGODB_URI in a git-ignored file (never typed on
// the command line, where shell history would keep the password):
//   node --env-file=prod.env dist/src/admin/add-receiver-cli.js <email>

import { createConnection } from 'mongoose';
import { createMongoStore } from '../store/mongo/store';
import { addReceiver } from './add-receiver';

async function main(): Promise<void> {
  // `process.argv[2]` = the first word after the script's path.
  const email = process.argv[2];
  const uri = process.env.MONGODB_URI ?? '';
  if (!email || !/^mongodb(\+srv)?:\/\//.test(uri)) {
    throw new Error(
      'Usage: MONGODB_URI in the environment; add-receiver-cli.js <email>',
    );
  }
  const connection = await createConnection(uri, {
    serverSelectionTimeoutMS: 10_000,
  })
    .asPromise()
    .catch((err: unknown) => {
      // The driver's message can name the host; the string stays out.
      const name = err instanceof Error ? err.name : 'unknown error';
      throw new Error(`Cannot connect to MongoDB (MONGODB_URI): ${name}`);
    });
  try {
    const store = await createMongoStore(connection);
    console.log(`${await addReceiver(store, email)}: ${email}`);
  } finally {
    // Close even on an error, or the process would wait on the socket.
    await connection.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
