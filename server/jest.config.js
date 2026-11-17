// Jest runs the TypeScript tests through ts-jest, so they are type-checked
// (D68). CommonJS (D87): jose ships only as ES modules, which Jest's
// CommonJS runtime cannot load, so ts-jest compiles jose's .js files too;
// every other package in node_modules stays untransformed.
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
    '^.+/node_modules/jose/.+\\.js$': ['ts-jest', { tsconfig: { allowJs: true, module: 'commonjs' } }],
  },
  transformIgnorePatterns: ['/node_modules/(?!jose/)'],
};
