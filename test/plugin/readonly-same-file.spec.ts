import { join } from 'path';
import { ReadonlyVisitor } from '../../lib/plugin/visitors/readonly.visitor';
import { PluginMetadataPrinter } from './helpers/metadata-printer';

// Fixture layout:
//   src/order.dto.ts   a DTO whose properties use classes, interfaces and type
//                      literals of its own file, exported or not, and a class
//                      of a module TypeScript refers to by its bare specifier
//   src/stream.d.ts    declares that module
const projectDir = join(__dirname, 'fixtures', 'readonly-same-file');

function printMetadata(esmCompatible: boolean) {
  const program = ReadonlyVisitor.createTsProgram(
    join(projectDir, 'tsconfig.json')
  );
  const visitor = new ReadonlyVisitor({
    pathToSource: join(projectDir, 'src'),
    dtoFileNameSuffix: ['.dto.ts'],
    esmCompatible
  });
  for (const sourceFile of program.getSourceFiles()) {
    if (!sourceFile.isDeclarationFile) {
      visitor.visit(program, sourceFile);
    }
  }
  return new PluginMetadataPrinter()
    .print({ [visitor.key]: visitor.collect() }, visitor.typeImports)
    .replace(/\s+/g, ' ');
}

describe('ReadonlyVisitor with types declared in the file of the DTO', () => {
  const output = printMetadata(false);

  it('should import the exported classes', () => {
    expect(output).toContain(
      `item: { required: true, type: () => t['./order.dto'].ItemDto }`
    );
    expect(output).toContain(
      `items: { required: true, type: () => [t['./order.dto'].ItemDto] }`
    );
  });

  it('should emit interfaces and type literals as a plain Object', () => {
    expect(output).not.toContain('].Object');
    for (const key of ['address', 'label', 'internalAddress']) {
      expect(output).toContain(
        `${key}: { required: true, type: () => Object }`
      );
    }
    for (const key of ['addresses', 'internalAddresses']) {
      expect(output).toContain(
        `${key}: { required: true, type: () => [Object] }`
      );
    }
  });

  it('should not reference a class that is not exported, nor an array of it', () => {
    expect(output).not.toContain('InternalDto');
  });
});

describe('ReadonlyVisitor with a type of a bare module specifier under ESM', () => {
  it('should reach the type through the awaited imports', () => {
    const output = printMetadata(true);

    expect(output).toContain(`['stream']: await import('stream')`);
    expect(output).toContain(
      `attachment: { required: true, type: () => t['stream'].Readable }`
    );
  });
});
