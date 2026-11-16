// Jest runs the TypeScript tests through ts-jest, so they are type-checked
// (D68). CommonJS (D87): when jose (ESM only) arrives with the login task,
// it gets one transformIgnorePatterns exception here.
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
};
