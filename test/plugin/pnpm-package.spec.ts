import { execFileSync } from 'node:child_process';
import { rmSync, symlinkSync } from 'node:fs';
import { join } from 'path';
import * as ts from 'typescript';
import { before } from '../../lib/plugin/compiler-plugin';

// Fixture layout (tsconfig: module "commonjs"), as pnpm installs packages:
//   src/order.dto.ts   imports `Status` and `Level` from shared-dto
//   node_modules/.pnpm/shared-dto@1.0.0/node_modules/shared-dto
//                      "exports" holds only ".", `Status` is declared in a
//                      non-entry file and `Level` is re-exported from
//                      core-types
//   node_modules/.pnpm/core-types@1.0.0/node_modules/core-types
//                      a dependency of shared-dto only, so it is linked next
//                      to shared-dto but not into the app's node_modules
//
// The symlinks pnpm creates are made here rather than committed, since a
// committed symlink breaks Windows checkouts.
const projectDir = join(__dirname, 'fixtures', 'pnpm-packages');
const storeDir = join(projectDir, 'node_modules', '.pnpm');
const links: Array<[link: string, target: string]> = [
  [
    join(projectDir, 'node_modules', 'shared-dto'),
    join(storeDir, 'shared-dto@1.0.0', 'node_modules', 'shared-dto')
  ],
  [
    join(storeDir, 'shared-dto@1.0.0', 'node_modules', 'core-types'),
    join(storeDir, 'core-types@1.0.0', 'node_modules', 'core-types')
  ]
];

function transpileFixture() {
  const parsedCmd = ts.getParsedCommandLineOfConfigFile(
    join(projectDir, 'tsconfig.json'),
    {},
    ts.sys as unknown as ts.ParseConfigFileHost
  );
  const { options, fileNames: rootNames } = parsedCmd!;
  const program = ts.createProgram({ options, rootNames });

  const sourceFile = program.getSourceFile(
    join(projectDir, 'src', 'order.dto.ts')
  )!;

  let output = '';
  program.emit(
    sourceFile,
    (_fileName, text) => {
      output = text;
    },
    undefined,
    false,
    { before: [before({ dtoFileNameSuffix: ['.dto.ts'] }, program)] }
  );
  return output;
}

function requiredSpecifiers(output: string) {
  return [...output.matchAll(/require\("([^"]+)"\)/g)]
    .map((match) => match[1])
    .filter((specifier) => specifier !== '@nestjs/swagger');
}

describe('CLI plugin with a type from a package that pnpm installs', () => {
  beforeAll(() => {
    for (const [link, target] of links) {
      rmSync(link, { force: true, recursive: true });
      // "junction" lets Windows link a directory without extra privileges,
      // other platforms ignore it.
      symlinkSync(target, link, 'junction');
    }
  });

  afterAll(() => {
    for (const [link] of links) {
      rmSync(link, { force: true, recursive: true });
    }
  });

  it('should import the type through the specifier the file imports it from', () => {
    const output = transpileFixture();

    expect(output).toContain('require("shared-dto").Status');
    expect(output).toContain('require("shared-dto").Level');
  });

  it('should emit specifiers that resolve in plain Node', () => {
    // Runs outside the test runner, whose module resolution differs from
    // Node's, from the directory the emitted file would live in.
    const specifiers = requiredSpecifiers(transpileFixture());
    expect(specifiers.length).toBeGreaterThan(0);

    const script = specifiers
      .map((specifier) => `require(${JSON.stringify(specifier)});`)
      .join('\n');
    expect(() =>
      execFileSync(process.execPath, ['-e', script], {
        cwd: join(projectDir, 'src'),
        stdio: 'pipe'
      })
    ).not.toThrow();
  });
});
