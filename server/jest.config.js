// Jest runs the TypeScript tests through ts-jest, so they are type-checked
// (D68). CommonJS (D87): jose ships only as ES modules, which Jest's
// CommonJS runtime cannot load, so ts-jest compiles jose's .js files too;
// every other package in node_modules stays untransformed.
// This file is plain JavaScript (.js), so it has no type annotations.
/** @type {import('jest').Config} */
// `module.exports = {...}`: CommonJS syntax, the way a .js file gives Jest its
// settings (ES `export default` is not used in this project; D87).
module.exports = {
  // Run tests in a plain Node environment (no browser).
  testEnvironment: 'node',
  // `<rootDir>` = the folder holding this file; only look in `test/`.
  roots: ['<rootDir>/test'],
  // `transform` = how to convert files before Jest runs them.
  transform: {
    // Regex: any file ending in .ts uses ts-jest with our tsconfig.json.
    // The `\\.` is a literal dot (the extra backslash is for JavaScript text).
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
    // jose's JavaScript files are ES modules, so compile them to CommonJS.
    '^.+/node_modules/jose/.+\\.js$': [
      'ts-jest',
      { tsconfig: { allowJs: true, module: 'commonjs' } },
    ],
  },
  // Do not transform files in node_modules, except jose (`(?!...)` = "not
  // followed by").
  transformIgnorePatterns: ['/node_modules/(?!jose/)'],
};
