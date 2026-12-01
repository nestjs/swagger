import * as ts from 'typescript';
import { before } from '../../lib/plugin/compiler-plugin';

describe('model class visitor: properties without a type annotation', () => {
  it('should document the type inferred from the initializer', () => {
    const fileName = 'pagination-query.dto.ts';
    const sourceText = `
export class PaginationQueryDto {
  page = 1;
  active = false;
  sort = 'asc';
  tags = ['a'];
  since = new Date();
  options = { a: 1 };
}
`;
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const host = ts.createCompilerHost(options);
    const getSourceFile = host.getSourceFile;
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === fileName
        ? ts.createSourceFile(name, sourceText, languageVersion)
        : getSourceFile.call(host, name, languageVersion, ...rest);
    const program = ts.createProgram([fileName], options, host);

    let output = '';
    program.emit(
      program.getSourceFile(fileName),
      (name, text) => {
        if (name.endsWith('.js')) {
          output = text;
        }
      },
      undefined,
      false,
      { before: [before({}, program)] }
    );

    expect(output).toContain(
      'page: { required: true, type: () => Number, default: 1 }'
    );
    expect(output).toContain(
      'active: { required: true, type: () => Boolean, default: false }'
    );
    expect(output).toContain(
      'sort: { required: true, type: () => String, default: "asc" }'
    );
    expect(output).toContain(
      `tags: { required: true, type: () => [String], default: ['a'] }`
    );
    expect(output).toContain(
      'since: { required: true, type: () => Date, default: new Date() }'
    );
    // A type that can't be referenced is still documented as an object
    expect(output).toContain(
      'options: { required: true, type: () => Object, default: { a: 1 } }'
    );
  });
});
