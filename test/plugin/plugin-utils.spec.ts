import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';
import {
  collectSourceImportSpecifiers,
  convertPath,
  replaceImportPath,
  safeDecodeURIComponent
} from '../../lib/plugin/utils/plugin-utils';

describe('collectSourceImportSpecifiers', () => {
  function collect(sourceText: string) {
    const fileName = '/repo/apps/api/src/items/item.dto.ts';
    const host = ts.createCompilerHost({});
    const originalGetSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === fileName
        ? ts.createSourceFile(name, sourceText, languageVersion, true)
        : originalGetSourceFile(name, languageVersion, ...rest);
    host.fileExists = (name) => name === fileName;
    host.readFile = (name) => (name === fileName ? sourceText : undefined);

    const program = ts.createProgram([fileName], {}, host);
    const sourceFile = program.getSourceFile(fileName)!;
    return {
      specifiers: collectSourceImportSpecifiers(
        sourceFile,
        program.getTypeChecker()
      ),
      sourceFile
    };
  }

  it('should collect a named import from a package specifier', () => {
    const { specifiers } = collect(
      `import { ItemStatus } from '@repo/shared/messages';\nexport class ItemDto { status: ItemStatus; }`
    );

    expect([...specifiers.values()].map((s) => s.specifier)).toEqual([
      '@repo/shared/messages'
    ]);
  });

  it('should keep the name a renamed import is exported under', () => {
    const { specifiers } = collect(
      `import { Status as ItemStatus } from '@repo/shared/messages';\nexport class ItemDto { status: ItemStatus; }`
    );

    expect([...specifiers.values()].map((s) => s.importedName)).toEqual([
      'Status'
    ]);
  });

  it('should ignore relative imports, which are rebased onto the output directory anyway', () => {
    const { specifiers } = collect(
      `import { ItemStatus } from './item-status';\nexport class ItemDto { status: ItemStatus; }`
    );

    expect(specifiers.size).toBe(0);
  });

  it('should ignore namespace imports, which resolve to the module rather than a type', () => {
    const { specifiers } = collect(
      `import * as shared from '@repo/shared/messages';\nexport class ItemDto { status: shared.ItemStatus; }`
    );

    expect(specifiers.size).toBe(0);
  });
});

describe('plugin-utils', () => {
  describe('convertPath', () => {
    it('should convert Windows backslashes to posix forward slashes', () => {
      expect(convertPath('C:\\Users\\test\\project\\src\\app.ts')).toBe(
        'C:/Users/test/project/src/app.ts'
      );
    });

    it('should collapse multiple slashes', () => {
      expect(convertPath('/mnt//Data//project')).toBe('/mnt/Data/project');
    });

    it('should pass through paths with non-ASCII characters unchanged', () => {
      expect(
        convertPath('/mnt/Data/testnéstcli/testcli/src/dto/test.dto')
      ).toBe('/mnt/Data/testnéstcli/testcli/src/dto/test.dto');
    });
  });

  describe('safeDecodeURIComponent', () => {
    it('should decode URL-encoded non-ASCII characters', () => {
      expect(
        safeDecodeURIComponent(
          '/mnt/Data/testn%C3%A9stcli/testcli/src/dto/test.dto'
        )
      ).toBe('/mnt/Data/testnéstcli/testcli/src/dto/test.dto');
    });

    it('should return the original string if already decoded', () => {
      expect(
        safeDecodeURIComponent(
          '/mnt/Data/testnéstcli/testcli/src/dto/test.dto'
        )
      ).toBe('/mnt/Data/testnéstcli/testcli/src/dto/test.dto');
    });

    it('should decode CJK characters', () => {
      expect(
        safeDecodeURIComponent('/home/%E4%B8%AD%E6%96%87/project/src/app.ts')
      ).toBe('/home/\u4e2d\u6587/project/src/app.ts');
    });

    it('should not throw on invalid percent sequences', () => {
      expect(safeDecodeURIComponent('/mnt/Data/100%/src/app.ts')).toBe(
        '/mnt/Data/100%/src/app.ts'
      );
    });
  });

  describe('replaceImportPath', () => {
    const sourceImport = {
      specifier: '@repo/shared/messages',
      declaredName: 'ItemStatus',
      importedName: 'ItemStatus'
    };

    it('should keep the package specifier the source file imports the type through', () => {
      // A workspace package: TypeScript resolved the type to the file that
      // declares it, which sits outside the project and is reached without
      // passing through node_modules.
      const typeReference =
        'import("/repo/packages/shared/dist/messages/item").ItemStatus';
      const fileName = '/repo/apps/api/src/items/item.dto.ts';

      const result = replaceImportPath(
        typeReference,
        fileName,
        {},
        sourceImport
      );

      expect(result.typeReference).toBe(
        'require("@repo/shared/messages").ItemStatus'
      );
      expect(result.importPath).toBe('@repo/shared/messages');
    });

    it('should use the name the package specifier exports the type under', () => {
      const typeReference =
        'import("/repo/packages/shared/dist/messages/item").ItemStatus.ACTIVE';
      const fileName = '/repo/apps/api/src/items/item.dto.ts';

      const result = replaceImportPath(
        typeReference,
        fileName,
        {},
        {
          ...sourceImport,
          importedName: 'Status'
        }
      );

      expect(result.typeReference).toBe(
        'require("@repo/shared/messages").Status.ACTIVE'
      );
    });

    it('should not use the package specifier for a type it does not import', () => {
      // e.g. the type argument of an imported `Observable<ItemDto>`
      const typeReference = 'import("/repo/apps/api/src/items/item").ItemDto';
      const fileName = '/repo/apps/api/src/items/item.dto.ts';

      const result = replaceImportPath(
        typeReference,
        fileName,
        {},
        sourceImport
      );

      expect(result.typeReference).toBe('require("./item").ItemDto');
    });

    it('should keep the package specifier without appending a file extension in esm output', () => {
      const typeReference =
        'import("/repo/packages/shared/dist/messages/item").ItemStatus';
      const fileName = '/repo/apps/api/src/items/item.dto.ts';

      const result = replaceImportPath(
        typeReference,
        fileName,
        {
          esmCompatible: true
        },
        sourceImport
      );

      expect(result.importPath).toBe('@repo/shared/messages');
      expect(result.typeReference).not.toContain('.js');
    });

    it('should still fold a node_modules path into its package name, ignoring the source specifier', () => {
      // node_modules paths already carry the package name, and the subpath
      // that normalizePackagePath keeps is more precise than the specifier
      // the file happens to import from.
      const typeReference =
        'import("/repo/node_modules/@scope/pkg/dist/types").SomeType';
      const fileName = '/repo/src/dto/test.dto.ts';

      const result = replaceImportPath(
        typeReference,
        fileName,
        {},
        {
          specifier: '@scope/pkg',
          declaredName: 'SomeType',
          importedName: 'SomeType'
        }
      );

      expect(result.importPath).toBe('@scope/pkg/dist/types');
    });

    describe('a node_modules package with an "exports" map', () => {
      // "@acme/shared" publishes "./locale" only, while the enum is declared
      // in "build/locale/locale", which Node refuses to load.
      const projectDir = fileURLToPath(
        new URL('./fixtures/exports-map-package', import.meta.url)
      );
      const fileName = join(projectDir, 'src', 'cjs', 'locale.dto.ts');
      // The TypeScript checker prints forward slashes even on Windows.
      const declarationPath = convertPath(
        join(projectDir, 'node_modules/@acme/shared/build/locale/locale')
      );
      const typeReference = `import("${declarationPath}").Locale`;
      const localeImport = {
        specifier: '@acme/shared/locale',
        declaredName: 'Locale',
        importedName: 'Locale'
      };

      it('should use the subpath the source file imports the type through', () => {
        const result = replaceImportPath(
          typeReference,
          fileName,
          {},
          localeImport
        );

        expect(result.typeReference).toBe(
          'require("@acme/shared/locale").Locale'
        );
        expect(result.importPath).toBe('@acme/shared/locale');
      });

      it('should not append a file extension to that subpath in esm output', () => {
        const result = replaceImportPath(
          typeReference,
          fileName,
          { esmCompatible: true },
          localeImport
        );

        expect(result.importPath).toBe('@acme/shared/locale');
        expect(result.typeName).toBe('Locale');
      });

      it('should use that subpath in readonly mode', () => {
        const result = replaceImportPath(
          typeReference,
          fileName,
          { readonly: true, pathToSource: join(projectDir, 'src') },
          localeImport
        );

        expect(result.importPath).toBe('@acme/shared/locale');
      });

      it('should keep the path of the declaring file for a type the source file does not import', () => {
        const result = replaceImportPath(typeReference, fileName, {});

        expect(result.importPath).toBe('@acme/shared/build/locale/locale');
      });
    });

    describe('a package subpath under esm', () => {
      // A fixture rather than an installed dependency, so the cases stay put:
      // "plain-pkg" ships no "exports" map and "mapped-pkg" publishes its
      // subpaths through one.
      const packagesDir = fileURLToPath(
        new URL('./fixtures/esm-packages', import.meta.url)
      );
      const fileName = join(packagesDir, 'src', 'test.dto.ts');
      const declarationOf = (pkg: string, file: string) =>
        join(packagesDir, 'node_modules', pkg, 'out', file);

      const importPathOf = (specifier: string, declarationFileName: string) =>
        replaceImportPath(
          `import("${specifier}").Status`,
          fileName,
          { esmCompatible: true },
          undefined,
          declarationFileName
        ).importPath;

      it('should get the extension the runtime needs to find it', () => {
        const specifier = join(
          packagesDir,
          'node_modules/plain-pkg/out/status'
        );

        expect(
          importPathOf(specifier, declarationOf('plain-pkg', 'status.d.ts'))
        ).toBe('plain-pkg/out/status.js');
      });

      it('should keep the one an "exports" map already publishes', () => {
        const specifier = join(
          packagesDir,
          'node_modules/mapped-pkg/out/status'
        );

        expect(
          importPathOf(specifier, declarationOf('mapped-pkg', 'status.d.mts'))
        ).toBe('mapped-pkg/out/status');
      });

      it('should get past a directory to the file beside it', () => {
        // "dir-pkg" holds both "out/" and "out.js". The subpath as written
        // names the directory, which ESM cannot import, while the file that
        // carries the extension is the one it can.
        const specifier = join(packagesDir, 'node_modules/dir-pkg/out');

        expect(
          importPathOf(specifier, declarationOf('dir-pkg', 'main.d.ts'))
        ).toBe('dir-pkg/out.js');
      });

      it('should not take a directory for a resolved file', () => {
        // "/index" is dropped upstream, so the subpath names the directory
        // that holds it. ESM cannot import a directory, and no extension turns
        // it into a file either.
        const specifier = join(packagesDir, 'node_modules/plain-pkg/out');

        expect(
          importPathOf(specifier, declarationOf('plain-pkg', 'main.d.ts'))
        ).toBe('plain-pkg/out');
      });

      it('should keep one the package publishes both ways', () => {
        // "both-pkg" exports the subpath and the same subpath with its
        // extension. The "exports" map decides what is reachable, so the
        // subpath is left as written.
        const specifier = join(packagesDir, 'node_modules/both-pkg/out/status');

        expect(
          importPathOf(specifier, declarationOf('both-pkg', 'status.d.ts'))
        ).toBe('both-pkg/out/status');
      });

      it('should keep one whose extension resolves no better', () => {
        // "typings-only" ships the declaration without a runtime file
        // beside it, so neither form reaches a file and appending an
        // extension would not make the specifier any more correct.
        const specifier = join(
          packagesDir,
          'node_modules/typings-only/out/status'
        );

        expect(
          importPathOf(specifier, declarationOf('typings-only', 'status.d.ts'))
        ).toBe('typings-only/out/status');
      });

      it('should keep the one that already carries its extension', () => {
        const specifier = join(
          packagesDir,
          'node_modules/plain-pkg/out/status.js'
        );

        expect(
          importPathOf(specifier, declarationOf('plain-pkg', 'status.d.ts'))
        ).toBe('plain-pkg/out/status.js');
      });

      it('should keep a package root extensionless', () => {
        // "/index" is dropped upstream, leaving the bare package name, which
        // resolves through "main".
        const specifier = join(packagesDir, 'node_modules/index-pkg/index');

        expect(
          importPathOf(
            specifier,
            join(packagesDir, 'node_modules/index-pkg/index.d.ts')
          )
        ).toBe('index-pkg');
      });
    });

    it('should produce relative path when import path contains URL-encoded non-ASCII characters', () => {
      // Simulates what TypeScript produces when the project path contains non-ASCII chars.
      // TypeScript may URL-encode the path in the type reference string.
      const typeReference =
        'import("/mnt/Data/testn%C3%A9stcli/testcli/src/entities/test.entity").TestEnum';
      const fileName =
        '/mnt/Data/testnéstcli/testcli/src/dto/test.dto.ts';
      const options = {};

      const result = replaceImportPath(typeReference, fileName, options);

      // The path should be relative, not absolute
      expect(result.typeReference).not.toContain('/mnt/Data');
      expect(result.typeReference).toContain('../entities/test.entity');
    });

    it('should produce relative path when both import and file contain non-ASCII characters without encoding', () => {
      const typeReference =
        'import("/mnt/Data/testnéstcli/testcli/src/entities/test.entity").TestEnum';
      const fileName =
        '/mnt/Data/testnéstcli/testcli/src/dto/test.dto.ts';
      const options = {};

      const result = replaceImportPath(typeReference, fileName, options);

      expect(result.typeReference).not.toContain('/mnt/Data');
      expect(result.typeReference).toContain('../entities/test.entity');
    });

    it('should produce relative path when file name contains URL-encoded non-ASCII characters', () => {
      const typeReference =
        'import("/mnt/Data/testnéstcli/testcli/src/entities/test.entity").TestEnum';
      const fileName =
        '/mnt/Data/testn%C3%A9stcli/testcli/src/dto/test.dto.ts';
      const options = {};

      const result = replaceImportPath(typeReference, fileName, options);

      expect(result.typeReference).not.toContain('/mnt/Data');
      expect(result.typeReference).toContain('../entities/test.entity');
    });

    it('should produce relative path when TypeScript escapes the characters of the project folder', () => {
      const result = replaceImportPath(
        'import("C:/Users/Jos\\u00E9/project/src/entities/test.entity").TestEnum',
        'C:/Users/José/project/src/dto/test.dto.ts',
        {}
      );

      expect(result).toEqual({
        typeReference: 'require("../entities/test.entity").TestEnum',
        importPath: '../entities/test.entity'
      });
    });

    it('should keep the non-ASCII characters of a source folder', () => {
      const result = replaceImportPath(
        'import("/root/project/src/usu\\u00E1rios/\\uD83D\\uDE80.entity").Usuario',
        '/root/project/src/dto/test.dto.ts',
        {}
      );

      expect(result).toEqual({
        typeReference: 'require("../usuários/🚀.entity").Usuario',
        importPath: '../usuários/🚀.entity'
      });
    });

    it('should handle paths without non-ASCII characters normally', () => {
      const typeReference =
        'import("/mnt/Data/testcli/src/entities/test.entity").TestEnum';
      const fileName = '/mnt/Data/testcli/src/dto/test.dto.ts';
      const options = {};

      const result = replaceImportPath(typeReference, fileName, options);

      expect(result.typeReference).not.toContain('/mnt/Data');
      expect(result.typeReference).toContain('../entities/test.entity');
    });

    it('should adjust relative path depth when outDir is deeper than rootDir (issue #2706)', () => {
      // Monorepo layout:
      //   rootDir : /project/apps/nest          (the app root, NOT src/)
      //   outDir  : /project/apps/nest/dist
      //   source  : /project/apps/nest/src/app.controller.ts
      //   output  : /project/apps/nest/dist/src/app.controller.js  ← src/ is preserved
      //   target  : /project/packages/math-helpers/dist/index
      //
      // Without correction `from` = src/, producing  ../../../packages/…  (3 levels)
      // With correction    `from` = dist/src/, producing ../../../../packages/… (4 levels)
      const typeReference =
        'import("/project/packages/math-helpers/dist/index").MathHelper';
      const fileName = '/project/apps/nest/src/app.controller.ts';
      const options = {
        rootDir: '/project/apps/nest',
        outDir: '/project/apps/nest/dist'
      };

      const result = replaceImportPath(typeReference, fileName, options);

      // Output file is at /project/apps/nest/dist/src/app.controller.js
      // Correct relative path: ../../../../packages/math-helpers/dist/index
      expect(result.typeReference).toContain(
        '../../../../packages/math-helpers/dist/index'
      );
    });

    it('should produce same path as baseline when outDir equals rootDir', () => {
      // When outDir and rootDir are at the same depth, the correction is a no-op.
      const typeReference =
        'import("/project/src/entities/test.entity").TestEnum';
      const fileName = '/project/src/dto/test.dto.ts';
      const options = {
        rootDir: '/project/src',
        outDir: '/project/src'
      };

      const result = replaceImportPath(typeReference, fileName, options);

      expect(result.typeReference).toContain('../entities/test.entity');
    });

    it('should remap import paths within rootDir to outDir (rootDir = src/)', () => {
      // Standard layout with rootDir pointing to src/:
      //   rootDir : /project/src
      //   outDir  : /project/dist
      //   source  : /project/src/dto/nested/test.dto.ts
      //   output  : /project/dist/dto/nested/test.dto.js
      //   import  : /project/src/entities/test.entity     (within rootDir)
      //   target  : /project/dist/entities/test.entity     (remapped to outDir)
      //
      // Without fix: require("../../../src/entities/test.entity")  (broken)
      // With fix:    require("../../entities/test.entity")          (correct)
      const typeReference =
        'import("/project/src/entities/test.entity").TestEnum';
      const fileName = '/project/src/dto/nested/test.dto.ts';
      const options = {
        rootDir: '/project/src',
        outDir: '/project/dist'
      };

      const result = replaceImportPath(typeReference, fileName, options);

      expect(result.typeReference).toContain('../../entities/test.entity');
      expect(result.typeReference).not.toContain('/src/');
    });

    it('should adjust relative path depth in readonly mode when outDir is deeper than rootDir', () => {
      // Readonly (SWC/metadata.ts generation) mode must rebase pathToSource
      // through outDir/rootDir the same way normal mode rebases the source
      // file's directory, since the generated metadata.ts effectively lives
      // at the output location, not the source location.
      const typeReference =
        'import("/project/src/entities/test.entity").TestEnum';
      const fileName = '/project/src/dto/nested/test.dto.ts';
      const readonlyOptions = {
        readonly: true,
        pathToSource: '/project/src/dto/nested',
        rootDir: '/project/src',
        outDir: '/project/dist'
      };
      const nonReadonlyOptions = {
        rootDir: '/project/src',
        outDir: '/project/dist'
      };

      const readonlyResult = replaceImportPath(
        typeReference,
        fileName,
        readonlyOptions
      );
      const nonReadonlyResult = replaceImportPath(
        typeReference,
        fileName,
        nonReadonlyOptions
      );

      expect(readonlyResult.importPath).not.toContain('/dist/');
      expect(readonlyResult.importPath).toBe(nonReadonlyResult.importPath);
    });

    it('should fall back to source-based path when outDir/rootDir are absent', () => {
      // Baseline behaviour must be preserved when options do not include outDir/rootDir.
      const typeReference =
        'import("/project/src/entities/test.entity").TestEnum';
      const fileName = '/project/src/dto/test.dto.ts';
      const options = {};

      const result = replaceImportPath(typeReference, fileName, options);

      expect(result.typeReference).toContain('../entities/test.entity');
    });

    it('should keep bare package specifiers untouched instead of relativizing them', () => {
      // Resolvable bare specifiers must not be rewritten into a relative path.
      const typeReference = 'import("typescript").Program';
      const fileName = '/project/src/dto/test.dto.ts';

      const result = replaceImportPath(typeReference, fileName, {
        esmCompatible: true
      });

      // Inline ESM mode hands back the parts needed to hoist a static import.
      expect(result.importPath).toBe('typescript');
      expect(result.typeName).toBe('Program');
      expect(result.typeReference).toBe('(await import("typescript")).Program');
      expect(result.typeReference).not.toContain('..');
    });

    it('should keep bare package specifiers untouched in readonly ESM mode', () => {
      const typeReference = 'import("typescript").Program';
      const fileName = '/project/src/dto/test.dto.ts';

      const result = replaceImportPath(typeReference, fileName, {
        esmCompatible: true,
        readonly: true,
        pathToSource: '/project/src'
      });

      // The metadata file awaits its imports up front, keyed by `importPath`.
      expect(result.importPath).toBe('typescript');
      expect(result.typeName).toBe('Program');
      expect(result.typeReference).toBe('await import("typescript")');
    });

    it('should resolve bare package specifiers in the emitted ESM build', () => {
      // The test runner transforms modules and supplies a `require` shim, so
      // the bare-specifier branch must be exercised in a real Node process
      // against the built output, where CommonJS `require` is not in scope.
      const builtEntry = new URL(
        '../../dist/plugin/utils/plugin-utils.js',
        import.meta.url
      );
      if (!existsSync(fileURLToPath(builtEntry))) {
        return;
      }

      const output = execFileSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `const m = await import(${JSON.stringify(builtEntry.href)});
           const r = m.replaceImportPath(
             'import("typescript").Program',
             '/project/src/dto/test.dto.ts',
             { esmCompatible: true }
           );
           console.log(JSON.stringify(r));`
        ],
        { encoding: 'utf8' }
      );

      expect(JSON.parse(output)).toEqual({
        typeReference: '(await import("typescript")).Program',
        typeName: 'Program',
        importPath: 'typescript'
      });
    });
  });
});
