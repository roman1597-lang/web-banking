// Jest's globalTeardown (jest.config.js): runs once, after the last test
// file, and stops the replica set mongo-setup.ts started. Same process, so
// the global variable that file declares is still set.

export default async function teardown(): Promise<void> {
  await globalThis.mongoReplSet?.stop();
}
