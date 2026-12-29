import { execFileSync } from 'node:child_process';
import { join } from 'path';
import * as ts from 'typescript';
import { before } from '../../lib/plugin/compiler-plugin';

// Fixture layout (tsconfig: module/moduleResolution "nodenext", strict):
//   src/locale.dto.ts              imports Locale from '@acme/shared/locale'
//   src/cjs/locale.dto.ts          the same, emitted as commonjs
//   node_modules/@acme/shared      "exports" publishes "./locale" only
//     build/locale/entry.d.ts      re-exports './locale'
//     build/locale/locale.d.ts     declares Locale
//
// TypeScript resolves the type to the file that declares it, a subpath the
// "exports" map does not publish, so Node refuses to load that path.
const projectDir = join(__dirname, 'fixtures', 'exports-map-package');
const packageSpecifier = '@acme/shared/locale';

function transpileFixture(
  dtoFileName: string,
  compilerOptions: ts.CompilerOptions = {}
) {
  const parsedCmd = ts.getParsedCommandLineOfConfigFile(
    join(projectDir, 'tsconfig.json'),
    {},
    ts.sys as unknown as ts.ParseConfigFileHost
  );
  const { fileNames: rootNames } = parsedCmd!;
  const options = { ...parsedCmd!.options, ...compilerOptions };
  const program = ts.createProgram({ options, rootNames });

  const sourceFile = program.getSourceFile(
    join(projectDir, 'src', dtoFileName)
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

describe('CLI plugin with a type imported from a package with an "exports" map', () => {
  it('should require the type through the subpath the source file imports', () => {
    const output = transpileFixture(join('cjs', 'locale.dto.ts'));

    expect(output).toContain(`enum: require("${packageSpecifier}").Locale`);
    expect(output).not.toContain('@acme/shared/build');
  });

  it('should require a type unioned with an alias of null and undefined through that subpath', () => {
    const output = transpileFixture(join('cjs', 'nullable-alias.dto.ts'));

    const region = `require("${packageSpecifier}").Region`;
    expect(output).toContain(
      `region: { required: false, type: () => ${region}`
    );
    expect(output).toContain(
      `regions: { required: false, type: () => [${region}]`
    );
    expect(output).toContain(
      `nullableRegions: { required: false, type: () => [${region}]`
    );
    expect(output).toContain(`enum: require("${packageSpecifier}").Locale`);
    expect(output).not.toContain('@acme/shared/build');
  });

  it('should use that subpath when "rootDir" contains node_modules', () => {
    const output = transpileFixture(join('cjs', 'locale.dto.ts'), {
      rootDir: projectDir
    });

    expect(output).toContain(`enum: require("${packageSpecifier}").Locale`);
    expect(output).not.toContain('@acme/shared/build');
  });

  it('should hoist the import under the subpath the source file imports', () => {
    const output = transpileFixture('locale.dto.ts');

    expect(output).toContain(
      `import * as openapi_import_1 from "${packageSpecifier}"`
    );
    expect(output).toContain('enum: openapi_import_1.Locale');
    expect(output).not.toContain('@acme/shared/build');
  });

  it('should emit a specifier that resolves in plain Node', () => {
    // Runs outside the test runner, whose module resolution differs from
    // Node's, from the directory the emitted file would live in.
    const output = transpileFixture(join('cjs', 'locale.dto.ts'));
    const specifier = /enum: require\("([^"]+)"\)\.Locale/.exec(output)?.[1];
    expect(specifier).toBeDefined();

    expect(() =>
      execFileSync(
        process.execPath,
        [
          '-e',
          `if (!require(${JSON.stringify(specifier)}).Locale) process.exit(1);`
        ],
        { cwd: join(projectDir, 'src', 'cjs'), stdio: 'pipe' }
      )
    ).not.toThrow();
  });
});
