import { resolve } from 'node:path';
import { contains, isHexadecimal, isHexColor } from 'class-validator';
import * as ts from 'typescript';
import { ApiProperty } from '../../lib/decorators';
import { before } from '../../lib/plugin/compiler-plugin';
import { pluginDebugLogger } from '../../lib/plugin/plugin-debug-logger';
import { ModelClassVisitor } from '../../lib/plugin/visitors/model-class.visitor';
import { ModelPropertiesAccessor } from '../../lib/services/model-properties-accessor';
import { SchemaObjectFactory } from '../../lib/services/schema-object-factory';
import { SwaggerTypesMapper } from '../../lib/services/swagger-types-mapper';
import {
  isEsmOutputFile,
  resolvePluginOptionsForFile
} from '../../lib/plugin/utils/module-format.util';
import { mergePluginOptions } from '../../lib/plugin/merge-options';
import {
  changedCatDtoText,
  changedCatDtoTextTranspiled,
  originalCatDtoText
} from './fixtures/changed-class.dto';
import {
  createCatDtoAltText,
  createCatDtoTextAltTranspiled
} from './fixtures/create-cat-alt.dto';
import {
  createCatDtoAlt2Text,
  createCatDtoTextAlt2Transpiled
} from './fixtures/create-cat-alt2.dto';
import {
  createCatExcludeDtoText,
  createCatExcludeDtoTextTranspiled,
  createCatIgnoreExcludeDtoTextTranspiled
} from './fixtures/create-cat-exclude.dto';
import {
  createCatExclusiveDtoText,
  createCatExclusiveDtoTextTranspiled
} from './fixtures/create-cat-exclusive.dto';
import {
  createCatPriorityDtoText,
  createCatPriorityDtoTextTranspiled
} from './fixtures/create-cat-priority.dto';
import {
  createCatDtoText,
  createCatDtoTextTranspiled
} from './fixtures/create-cat.dto';
import {
  es5CreateCatDtoText,
  es5CreateCatDtoTextTranspiled,
  es5CreateCatDtoTextTranspiledV5
} from './fixtures/es5-class.dto';
import {
  nullableDtoText,
  nullableDtoTextTranspiled
} from './fixtures/nullable.dto';
import {
  parameterPropertyDtoText,
  parameterPropertyDtoTextTranspiled
} from './fixtures/parameter-property.dto';
import {
  parameterPropertyHiddenDtoText,
  parameterPropertyHiddenDtoTextTranspiled
} from './fixtures/parameter-property-hidden.dto';
import {
  stringLiteralDtoText,
  stringLiteralDtoTextTranspiled
} from './fixtures/string-literal.dto';
import {
  createCatMatchesDtoText,
  createCatMatchesDtoTextTranspiled
} from './fixtures/create-cat-matches.dto';
import {
  booleanLiteralDtoText,
  booleanLiteralDtoTextTranspiled
} from './fixtures/boolean-literal.dto';
import {
  stringLiteralUnionDtoText,
  singleLiteralDtoText
} from './fixtures/string-literal-union.dto';
import {
  recordDtoText,
  recordDtoTextTranspiled
} from './fixtures/record-type.dto';
import { temporalDtoText } from './fixtures/temporal.dto';

import {
  readonlyArrayDtoText,
  readonlyArrayDtoTextTranspiled
} from './fixtures/readonly-array.dto';
import { tupleDtoText, tupleDtoTextTranspiled } from './fixtures/tuple.dto';
import {
  unnamedTypeDtoText,
  unnamedTypeDtoTextTranspiled
} from './fixtures/unnamed-type.dto';
import {
  positiveNegativeDtoText,
  positiveNegativeDtoTextTranspiled
} from './fixtures/positive-negative.dto';
import {
  inlineObjectArrayDtoText,
  inlineObjectArrayDtoTextTranspiled
} from './fixtures/inline-object-array.dto';

describe('API model properties', () => {
  it.each(['true', 'false'])(
    'should preserve a synthetic boolean identifier default of %s',
    (value) => {
      const property = ts.factory.createPropertyDeclaration(
        undefined,
        'enabled',
        undefined,
        ts.factory.createKeywordTypeNode(ts.SyntaxKind.BooleanKeyword),
        ts.factory.createIdentifier(value)
      );
      const assignment =
        new ModelClassVisitor().createDefaultPropertyAssignment(
          ts.factory,
          property,
          ts.factory.createNodeArray(),
          {}
        );
      const source = ts.createSourceFile('', '', ts.ScriptTarget.Latest);

      expect(
        ts
          .createPrinter()
          .printNode(ts.EmitHint.Unspecified, assignment, source)
      ).toBe(`default: ${value}`);
    }
  );

  it.each(['true', 'false', '42', '"false"'])(
    'should preserve a parsed literal default of %s',
    (value) => {
      const source = ts.createSourceFile(
        'literal.dto.ts',
        `class LiteralDto { value = ${value}; }`,
        ts.ScriptTarget.Latest,
        true
      );
      const declaration = source.statements[0] as ts.ClassDeclaration;
      const property = declaration.members[0] as ts.PropertyDeclaration;
      const assignment =
        new ModelClassVisitor().createDefaultPropertyAssignment(
          ts.factory,
          property,
          ts.factory.createNodeArray(),
          {}
        );

      expect(
        ts
          .createPrinter()
          .printNode(ts.EmitHint.Unspecified, assignment, source)
      ).toBe(`default: ${value}`);
    }
  );

  it('should add the metadata factory when no decorators exist, and generated propertyKey is title', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'create-cat.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(createCatDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              classValidatorShim: true,
              dtoKeyOfComment: 'title',
              introspectComments: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(createCatDtoTextTranspiled);
  });

  it('should add partial metadata factory when some decorators exist', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'create-cat.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(createCatDtoAltText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(createCatDtoTextAltTranspiled);
  });

  it('should add partial metadata factory when some decorators exist when exist node without type', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'create-cat-alt2.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(createCatDtoAlt2Text, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(createCatDtoTextAlt2Transpiled);
  });

  it('should read @example values written on the line after the tag', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'next-line-example.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      export class NextLineExampleDto {
        /**
         * @example
         * 42
         */
        count: number;

        /**
         * @example
         * 'version 123'
         */
        version: string;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `count: { required: true, type: () => Number, example: 42 }`
    );
    expect(result.outputText).toContain(
      `version: { required: true, type: () => String, example: "version 123" }`
    );
  });

  it('should read objects and arrays in @example values written over several lines', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'multi-line-example.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      export class MultiLineExampleDto {
        /**
         * @example
         * {
         *   "street": "1 Main St",
         *   "city": "Lahore"
         * }
         * @memberof MultiLineExampleDto
         */
        address: Record<string, string>;

        /**
         * @example [
         *   'a',
         *   'b'
         * ]
         * Some note about it
         */
        tags: string[];

        /**
         * @example [1, 2]
         * @example [
         *   3
         * ]
         */
        scores: number[];

        /**
         * @example 5
         * Some note about it
         */
        count: number;

        /**
         * @example {
         *   not json
         * }
         */
        invalid: Record<string, string>;

        /**
         * @example [
         *   "a"
         * ]
         */
        text: string;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `address: { required: true, type: "object", additionalProperties: { type: "string" }, example: { "street": "1 Main St", "city": "Lahore" } }`
    );
    expect(result.outputText).toContain(
      `tags: { required: true, type: () => [String], example: ["a", "b"] }`
    );
    expect(result.outputText).toContain(
      `scores: { required: true, type: () => [Number], examples: [[1, 2], [3]] }`
    );
    expect(result.outputText).toContain(
      `count: { required: true, type: () => Number, example: 5 }`
    );
    expect(result.outputText).toContain(
      `invalid: { required: true, type: "object", additionalProperties: { type: "string" }, example: "{" }`
    );
    expect(result.outputText).toContain(
      `text: { required: true, type: () => String, example: "[" }`
    );
  });

  it('should keep apostrophes in double-quoted @example values', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'apostrophe-example.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      export class ApostropheExampleDto {
        /** @example "O'Brien" */
        surname: string;

        /** @example ["O'Brien", "Don't"] */
        surnames: string[];

        /** @example { "surname": "O'Brien" } */
        person: Record<string, string>;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `surname: { required: true, type: () => String, example: "O'Brien" }`
    );
    expect(result.outputText).toContain(
      `surnames: { required: true, type: () => [String], example: ["O'Brien", "Don't"] }`
    );
    expect(result.outputText).toContain(
      `person: { required: true, type: "object", additionalProperties: { type: "string" }, example: { "surname": "O'Brien" } }`
    );
  });

  it('should read the JSDoc comment that follows other leading comments', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'leading-comments.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      export class LeadingCommentsDto {
        id: string; // primary key

        /** The name */
        name: string;

        // legacy: string;
        /**
         * The age
         * @example 3
         */
        age: number;

        /* eslint-disable-next-line */
        /** The color */
        color: string;

        /** Old description */
        /** New description */
        label: string;

        /** The nickname */
        // TODO: rename
        nickname: string;

        /** The title */
        /**/
        title: string;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `name: { required: true, type: () => String, description: "The name" }`
    );
    expect(result.outputText).toContain(
      `age: { required: true, type: () => Number, description: "The age", example: 3 }`
    );
    expect(result.outputText).toContain(
      `color: { required: true, type: () => String, description: "The color" }`
    );
    expect(result.outputText).toContain(
      `label: { required: true, type: () => String, description: "New description" }`
    );
    expect(result.outputText).toContain(
      `nickname: { required: true, type: () => String, description: "The nickname" }`
    );
    expect(result.outputText).toContain(
      `title: { required: true, type: () => String, description: "The title" }`
    );
  });

  it('should keep @example values as strings for optional string properties', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'optional-string-example.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      export class OptionalStringExampleDto {
        /** @example 12345 */
        zip?: string;

        /** @example 12345 */
        zipOrNull: string | null;

        /** @example 12345 */
        zipOrNullOrUndefined?: string | null;

        /** @example true */
        flag?: string;

        /** @example 12345 */
        code?: string | number;

        /** @example ignore this */
        note?: string;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `zip: { required: false, type: () => String, example: "12345" }`
    );
    expect(result.outputText).toContain(
      `zipOrNull: { required: true, type: () => String, nullable: true, example: "12345" }`
    );
    expect(result.outputText).toContain(
      `zipOrNullOrUndefined: { required: false, type: () => String, nullable: true, example: "12345" }`
    );
    expect(result.outputText).toContain(
      `flag: { required: false, type: () => String, example: "true" }`
    );
    expect(result.outputText).toContain(
      `code: { required: false, type: () => Object, example: 12345 }`
    );
    expect(result.outputText).toContain(
      `note: { required: false, type: () => String }`
    );
  });

  it('should manage imports statements when code "downleveled"', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES5,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'es5-class.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(es5CreateCatDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });

    const [tsVersionMajor] = ts.versionMajorMinor?.split('.').map((x) => +x);

    if (tsVersionMajor === 5) {
      expect(result.outputText).toEqual(es5CreateCatDtoTextTranspiledV5);
    } else {
      expect(result.outputText).toEqual(es5CreateCatDtoTextTranspiled);
    }
  });

  it('should support & understand nullable type unions', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'nullable.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(nullableDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(nullableDtoTextTranspiled);
  });

  it('should reference Temporal types instead of Object', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'temporal.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(temporalDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    const temporal = (name: string) =>
      `typeof Temporal !== "undefined" ? Temporal.${name} : Object`;
    expect(result.outputText).toContain(
      `return { createdAt: { required: true, type: () => ${temporal('Instant')} }, ` +
        `day: { required: true, type: () => ${temporal('PlainDate')} }, ` +
        `ttl: { required: true, type: () => ${temporal('Duration')} }, ` +
        `times: { required: true, type: () => [${temporal('Instant')}] }, ` +
        `endedAt: { required: true, type: () => ${temporal('Instant')}, nullable: true } };`
    );
  });

  it('should resolve Temporal types to Object when the runtime has no global Temporal', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'temporal.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(temporalDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });

    // Runs the emitted module with `Temporal` bound to the given value, so the
    // global (present or not in this Node.js version) plays no part.
    const resolveTypes = (temporal: unknown) => {
      const exports: Record<string, any> = {};
      new Function('exports', 'require', 'Temporal', result.outputText)(
        exports,
        () => ({}),
        temporal
      );
      const metadata = exports.EventDto._OPENAPI_METADATA_FACTORY();
      return Object.fromEntries(
        Object.entries(metadata).map(([key, value]: [string, any]) => [
          key,
          value.type()
        ])
      );
    };

    expect(resolveTypes(undefined)).toEqual({
      createdAt: Object,
      day: Object,
      ttl: Object,
      times: [Object],
      endedAt: Object
    });

    const Temporal = {
      Instant: class Instant {},
      PlainDate: class PlainDate {},
      Duration: class Duration {}
    };
    expect(resolveTypes(Temporal)).toEqual({
      createdAt: Temporal.Instant,
      day: Temporal.PlainDate,
      ttl: Temporal.Duration,
      times: [Temporal.Instant],
      endedAt: Temporal.Instant
    });
  });

  it('should keep the type of unions with both null and undefined', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'null-and-undefined.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      enum Status {
        ENABLED,
        DISABLED
      }

      class Item {}

      export class NullAndUndefinedDto {
        text: string | null | undefined;
        item: Item | null | undefined;
        status: Status | null | undefined;
        optionalText?: string | null | undefined;
        texts: string[] | null | undefined;
        statuses: Status[] | null | undefined;
        color: 'red' | 'green' | null | undefined;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `text: { required: true, type: () => String, nullable: true }`
    );
    expect(result.outputText).toContain(
      `item: { required: true, type: () => Item, nullable: true }`
    );
    expect(result.outputText).toContain(
      `status: { required: true, nullable: true, enum: Status }`
    );
    expect(result.outputText).toContain(
      `optionalText: { required: false, type: () => String, nullable: true }`
    );
    expect(result.outputText).toContain(
      `texts: { required: true, type: () => [String], nullable: true }`
    );
    expect(result.outputText).toContain(
      `statuses: { required: true, nullable: true, enum: Status, isArray: true }`
    );
    expect(result.outputText).toContain(
      `color: { required: true, nullable: true, enum: ["red", "green"] }`
    );
    expect(result.outputText).not.toContain(`type: () => Object`);
  });

  it('should emit additionalProperties for Record/index-signature types', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'record-type.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(recordDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(recordDtoTextTranspiled);
  });

  it('should emit a valid schema for the items of arrays in records', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'record-array.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      class Cat {
        name: string;
      }

      export class RecordArrayDto {
        catsByBreed: Record<string, Cat[]>;
        catsByRow: { [row: string]: Cat[][] };
        values: Record<string, unknown[]> | null;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `catsByBreed: { required: true, type: "object", additionalProperties: { type: "array", items: {} } }`
    );
    expect(result.outputText).toContain(
      `catsByRow: { required: true, type: "object", additionalProperties: { type: "array", items: { type: "array", items: {} } } }`
    );
    expect(result.outputText).toContain(
      `values: { required: true, type: "object", additionalProperties: { type: "array", items: {} }, nullable: true }`
    );
  });

  it('should type readonly arrays like mutable ones', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'readonly-array.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(readonlyArrayDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(readonlyArrayDtoTextTranspiled);
  });

  it('should type tuples as arrays of their element type', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'tuple.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(tupleDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(tupleDtoTextTranspiled);
  });

  it('should document types it cannot name as objects', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'unnamed-type.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(unnamedTypeDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ parameterProperties: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(unnamedTypeDtoTextTranspiled);
  });

  it('should not report a type it cannot name as a circular dependency', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
      strict: true
    };
    const filename = 'unnamed-type.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(unnamedTypeDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ parameterProperties: true }, fakeProgram)]
      }
    });
    const exports: Record<string, any> = {};
    new Function('exports', 'require', 'ApiProperty', result.outputText)(
      exports,
      () => ({}),
      ApiProperty
    );

    const schemas: Record<string, any> = {};
    new SchemaObjectFactory(
      new ModelPropertiesAccessor(),
      new SwaggerTypesMapper()
    ).exploreModelSchema(exports.ReportDto, schemas);

    expect(schemas.ReportDto.properties).toEqual({
      page: { type: 'object' },
      pages: { type: 'array', items: { type: 'object' }, nullable: true },
      labels: { type: 'object' },
      filter: {
        type: 'object',
        properties: { tags: { type: 'object' } },
        required: ['tags']
      },
      decorated: { $ref: '#/components/schemas/PageDto' },
      bytes: { type: 'object' }
    });
    expect(schemas.PageDto.properties).toEqual({
      cursor: { type: 'object' },
      items: { type: 'array', items: { type: 'object' } },
      rows: {
        type: 'array',
        items: { type: 'array', items: { type: 'object' } }
      }
    });
  });

  it('should document @IsPositive() and @IsNegative() as exclusive bounds of 0', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'positive-negative.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(positiveNegativeDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ classValidatorShim: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(positiveNegativeDtoTextTranspiled);
  });

  it('should document @IsHexColor() and @IsHexadecimal() with patterns that ignore case', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'hex.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(
      `
import { IsHexadecimal, IsHexColor } from 'class-validator';

export class HexDto {
    @IsHexColor()
    color: string;
    @IsHexadecimal()
    hex: string;
}
`,
      {
        compilerOptions: options,
        fileName: filename,
        transformers: {
          before: [before({ classValidatorShim: true }, fakeProgram)]
        }
      }
    );
    const patternOf = (key: string) =>
      new RegExp(
        JSON.parse(
          result.outputText.match(
            new RegExp(`${key}: \\{[^}]*pattern: ("[^"]*")`)
          )[1]
        )
      );

    const colors = ['#ff00aa', '#FF00AA', 'Ff00aA', '#abc', '#abcd', '#xyz'];
    for (const color of colors) {
      expect(patternOf('color').test(color)).toBe(isHexColor(color));
    }
    const hexValues = ['deadbeef', 'DEADBEEF', '0xff', '0XFF', '0hAb', '0xg'];
    for (const hex of hexValues) {
      expect(patternOf('hex').test(hex)).toBe(isHexadecimal(hex));
    }
  });

  it('should escape the seed of @Contains() in the pattern', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'contains.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(
      `
import { Contains } from 'class-validator';

export class ContactDto {
    @Contains('+1')
    phone: string;
    @Contains('.com')
    email: string;
}
`,
      {
        compilerOptions: options,
        fileName: filename,
        transformers: {
          before: [before({ classValidatorShim: true }, fakeProgram)]
        }
      }
    );
    const patternOf = (key: string) =>
      new RegExp(
        JSON.parse(
          result.outputText.match(
            new RegExp(`${key}: \\{[^}]*pattern: ("[^"]*")`)
          )[1]
        )
      );

    for (const phone of ['+1 555 0100', '1 555 0100']) {
      expect(patternOf('phone').test(phone)).toBe(contains(phone, '+1'));
    }
    for (const email of ['cat@example.com', 'cat@example-com.org']) {
      expect(patternOf('email').test(email)).toBe(contains(email, '.com'));
    }
  });

  it('should type inline object arrays written with Array or readonly', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'inline-object-array.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(inlineObjectArrayDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(inlineObjectArrayDtoTextTranspiled);
  });

  it('should remove properties from metadata when properties removed from dto', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES5,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'changed-class.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    ts.transpileModule(originalCatDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });

    const changedResult = ts.transpileModule(changedCatDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });

    expect(changedResult.outputText).toEqual(changedCatDtoTextTranspiled);
  });

  it('should support & understand string literals', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'string-literal.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(stringLiteralDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(stringLiteralDtoTextTranspiled);
  });

  it('should support & understand boolean literal types', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'boolean-literal.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(booleanLiteralDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(booleanLiteralDtoTextTranspiled);
  });

  it('should support & understand parameter properties', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'parameter-property.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(parameterPropertyDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              introspectComments: true,
              classValidatorShim: true,
              parameterProperties: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(parameterPropertyDtoTextTranspiled(true));

    const esmResult = ts.transpileModule(parameterPropertyDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              introspectComments: true,
              esmCompatible: true,
              classValidatorShim: true,
              parameterProperties: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(esmResult.outputText).toEqual(
      parameterPropertyDtoTextTranspiled(true)
    );
  });

  it('should support parameter properties declared with override only', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'override-parameter-property.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(
      `
export class BaseDto {
  constructor(public name: string | number, public label: string | number) {}
}

export class NarrowedDto extends BaseDto {
  constructor(override name: string, override readonly label: string) {
    super(name, label);
  }
}
`,
      {
        compilerOptions: options,
        fileName: filename,
        transformers: {
          before: [before({ parameterProperties: true }, fakeProgram)]
        }
      }
    );

    expect(result.outputText).toContain(
      'return { name: { required: true, type: () => String }, label: { required: true, type: () => String } };'
    );
  });

  it('should apply the hide rules to parameter properties', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'parameter-property-hidden.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(parameterPropertyHiddenDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              classTransformerShim: true,
              parameterProperties: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(
      parameterPropertyHiddenDtoTextTranspiled()
    );

    const exclusiveResult = ts.transpileModule(parameterPropertyHiddenDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              classTransformerShim: 'exclusive',
              parameterProperties: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(exclusiveResult.outputText).toEqual(
      parameterPropertyHiddenDtoTextTranspiled(true)
    );
  });

  it('should infer ESM-compatible output for NodeNext ESM files', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      target: ts.ScriptTarget.ES2020
    };
    const filename = resolve(process.cwd(), 'parameter-property.dto.ts');
    const sourceFile = ts.createSourceFile(
      filename,
      parameterPropertyDtoText,
      ts.ScriptTarget.ES2020,
      false,
      ts.ScriptKind.TS
    );

    expect(isEsmOutputFile(sourceFile, options)).toBe(true);
  });

  it('should emit the CommonJS openapi import when esmCompatible is explicitly disabled', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      target: ts.ScriptTarget.ES2020,
      experimentalDecorators: true
    };
    // An ".mts" file is unambiguously ESM, so auto-detection and the explicit
    // opt-out disagree — which is exactly what makes this a regression guard.
    const filename = 'create-cat.dto.mts';
    const fakeProgram = ts.createProgram([filename], options);

    const transpileWith = (pluginOptions: Record<string, any>) =>
      ts.transpileModule(createCatDtoText, {
        compilerOptions: options,
        fileName: filename,
        transformers: {
          before: [
            before(
              {
                ...pluginOptions,
                dtoFileNameSuffix: ['.dto.ts', '.dto.mts']
              },
              fakeProgram
            )
          ]
        }
      }).outputText;

    const openapiImportOf = (output: string) =>
      output.split('\n').find((line) => line.includes('openapi'));

    expect(openapiImportOf(transpileWith({}))).toContain(
      'import * as openapi from "@nestjs/swagger"'
    );
    expect(openapiImportOf(transpileWith({ esmCompatible: true }))).toContain(
      'import * as openapi from "@nestjs/swagger"'
    );
    // The user's explicit opt-out must survive per-file option resolution.
    expect(openapiImportOf(transpileWith({ esmCompatible: false }))).toContain(
      'require("@nestjs/swagger")'
    );
  });

  it('should hoist static imports instead of emitting `await import` in inline ESM output', () => {
    // Regression test for https://github.com/nestjs/swagger/issues/4079:
    // a cross-file enum/class reference must not produce `await import(...)`
    // inside the synchronous `_OPENAPI_METADATA_FACTORY()` method.
    const tsconfigPath = resolve(
      __dirname,
      'fixtures',
      'project',
      'tsconfig.json'
    );
    const parsedCmd = ts.getParsedCommandLineOfConfigFile(
      tsconfigPath,
      undefined,
      ts.sys as unknown as ts.ParseConfigFileHost
    );
    const program = ts.createProgram({
      options: {
        ...parsedCmd!.options,
        module: ts.ModuleKind.ES2022,
        moduleResolution: ts.ModuleResolutionKind.Node10,
        declaration: false,
        sourceMap: false,
        incremental: false,
        noEmit: false
      },
      rootNames: parsedCmd!.fileNames
    });
    const dtoPath = resolve(
      __dirname,
      'fixtures',
      'project',
      'cats',
      'dto',
      'create-cat.dto.ts'
    );
    const sourceFile = program.getSourceFile(dtoPath);
    expect(sourceFile).toBeDefined();

    let output = '';
    program.emit(
      sourceFile,
      (fileName, text) => {
        if (fileName.endsWith('create-cat.dto.js')) {
          output = text;
        }
      },
      undefined,
      false,
      {
        before: [
          before(
            {
              esmCompatible: true,
              classValidatorShim: true,
              introspectComments: true
            },
            program
          )
        ]
      }
    );

    // No lazy `require`/`await import` may remain in the ESM output.
    expect(output).not.toContain('await import');
    expect(output).not.toContain('require(');

    // Cross-file references go through hoisted static namespace imports.
    const enumImport = output.match(
      /import \* as (openapi_import_\d+) from "\.\/pagination-query\.dto\.js";/
    );
    expect(enumImport).toBeTruthy();
    expect(output).toContain(`enum: ${enumImport![1]}.LettersEnum`);

    const tagImport = output.match(
      /import \* as (openapi_import_\d+) from "\.\/tag\.dto\.js";/
    );
    expect(tagImport).toBeTruthy();
    expect(output).toContain(`type: () => [${tagImport![1]}.TagDto]`);

    // Same-file types are referenced directly.
    expect(output).toContain('type: () => SameFileClass');
    expect(output).toContain('enum: CategoryState');

    // The emitted file must parse as valid ESM (the original bug was a
    // SyntaxError thrown when loading the compiled file).
    const emittedFile = ts.createSourceFile(
      'create-cat.dto.js',
      output,
      ts.ScriptTarget.ES2022,
      true,
      ts.ScriptKind.JS
    );
    expect((emittedFile as any).parseDiagnostics).toEqual([]);
  });

  it('should honor an explicit esmCompatible opt-out through the resolved options', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      target: ts.ScriptTarget.ES2020
    };
    const filename = resolve(process.cwd(), 'parameter-property.dto.ts');
    const sourceFile = ts.createSourceFile(
      filename,
      parameterPropertyDtoText,
      ts.ScriptTarget.ES2020,
      false,
      ts.ScriptKind.TS
    );
    const pluginOptions = mergePluginOptions({ esmCompatible: false });

    // The explicit setting must survive the per-file resolution, which spreads
    // the options object before handing it to the import-updating visitors.
    const resolvedOptions = resolvePluginOptionsForFile(
      pluginOptions,
      sourceFile,
      options
    );

    expect(resolvedOptions.esmCompatible).toBe(false);
    expect(isEsmOutputFile(sourceFile, options, resolvedOptions)).toBe(false);
  });

  it('should ignore Exclude decorator', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'create-cat-exclude.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(createCatExcludeDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              classValidatorShim: true,
              classTransformerShim: false,
              dtoKeyOfComment: 'title',
              introspectComments: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(createCatIgnoreExcludeDtoTextTranspiled);
  });

  it('should hide properties decorated with the Exclude decorator', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'create-cat-exclude.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(createCatExcludeDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              classValidatorShim: true,
              classTransformerShim: true,
              dtoKeyOfComment: 'title',
              introspectComments: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(createCatExcludeDtoTextTranspiled);
  });

  it('should hide a property with conflicting decorators', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'create-cat-priority.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const debugLoggerSpy = vi.spyOn(pluginDebugLogger, 'debug');

    const result = ts.transpileModule(createCatPriorityDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              classValidatorShim: true,
              classTransformerShim: true,
              dtoKeyOfComment: 'title',
              introspectComments: true,
              debug: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(createCatPriorityDtoTextTranspiled);
    expect(debugLoggerSpy).toHaveBeenCalledWith(
      '"CreateCatDto->hidden" has conflicting decorators, excluding as @ApiHideProperty() takes priority.'
    );
  });

  it('should add the metadata factory only when decorators exist', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'create-cat-exclusive.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(createCatExclusiveDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              classValidatorShim: true,
              classTransformerShim: 'exclusive',
              dtoKeyOfComment: 'title',
              introspectComments: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(result.outputText).toEqual(createCatExclusiveDtoTextTranspiled);
  });

  it('should skip default property when skipDefaultValues is true', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'default-value.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const defaultValueDtoText = `
      import { ApiProperty } from '../../decorators';
      export class DefaultValueDto {
        @ApiProperty()
        count: number = 5;
      }
    `;

    const resultWithoutSkip = ts.transpileModule(defaultValueDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: true },
            fakeProgram
          )
        ]
      }
    });
    expect(resultWithoutSkip.outputText).toContain(`default: 5`);

    const resultWithSkip = ts.transpileModule(defaultValueDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              introspectComments: true,
              classValidatorShim: true,
              skipDefaultValues: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(resultWithSkip.outputText).not.toContain(`default: 5`);
  });

  it('should auto-fill enumName when autoFillEnumName option is true', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'enum-name.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const enumDtoText = `
      export enum StatusEnum { Active = 'active', Inactive = 'inactive' }
      import { ApiProperty } from '../../decorators';
      export class EnumNameDto {
        @ApiProperty()
        status: StatusEnum;
      }
    `;

    const resultWithoutOption = ts.transpileModule(enumDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            { introspectComments: true, classValidatorShim: false },
            fakeProgram
          )
        ]
      }
    });
    expect(resultWithoutOption.outputText).not.toContain(
      `enumName: "StatusEnum"`
    );

    const resultWithOption = ts.transpileModule(enumDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before(
            {
              introspectComments: true,
              classValidatorShim: false,
              autoFillEnumName: true
            },
            fakeProgram
          )
        ]
      }
    });
    expect(resultWithOption.outputText).toContain(`enumName: "StatusEnum"`);
  });

  it('should strip regex delimiters and flags from @Matches patterns', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(createCatMatchesDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ classValidatorShim: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(createCatMatchesDtoTextTranspiled);
  });

  it('should auto-generate enum array for string literal union types', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'string-literal-union.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(stringLiteralUnionDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `color: { required: true, enum: ["red", "green", "blue"] }`
    );
    expect(result.outputText).toContain(
      `optionalColor: { required: false, enum: ["red", "green", "blue"] }`
    );
    expect(result.outputText).toContain(
      `nullableColor: { required: true, nullable: true, enum: ["red", "green", "blue"] }`
    );
    expect(result.outputText).toContain(
      `inlineUnion: { required: true, enum: ["active", "inactive"] }`
    );
    expect(result.outputText).toContain(
      `nullableInlineUnion: { required: true, nullable: true, enum: ["active", "inactive"] }`
    );
    expect(result.outputText).toContain(
      `statusCode: { required: true, enum: [200, 400, 500] }`
    );
    expect(result.outputText).toContain(
      `inlineNumberUnion: { required: true, enum: [1, 2, 3] }`
    );
    expect(result.outputText).not.toContain(`type: () => Object`);
  });

  it('should emit negative members of numeric literal unions', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'negative-literal-union.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      type Direction = -1 | 1;

      export class NegativeLiteralUnionDto {
        level: -1 | 0 | 1;
        direction?: Direction;
        offset: -2.5 | 2.5 | null;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `level: { required: true, enum: [0, 1, -1] }`
    );
    expect(result.outputText).toContain(
      `direction: { required: false, enum: [1, -1] }`
    );
    expect(result.outputText).toContain(
      `offset: { required: true, nullable: true, enum: [2.5, -2.5] }`
    );

    const parameterPropertyText = `
      export class NegativeLiteralUnionDto {
        constructor(public level: -1 | 1) {}
      }
    `;

    const parameterPropertyResult = ts.transpileModule(parameterPropertyText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ parameterProperties: true }, fakeProgram)]
      }
    });

    expect(parameterPropertyResult.outputText).toContain(
      `level: { required: true, enum: [1, -1] }`
    );
  });

  it('should produce enum metadata for single literal types', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'single-literal.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(singleLiteralDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `aliasSingle: { required: true, enum: ["red"] }`
    );
    expect(result.outputText).toContain(
      `inlineSingle: { required: true, enum: ["red"] }`
    );
    expect(result.outputText).toContain(
      `aliasSingleNumber: { required: true, enum: [42] }`
    );
    expect(result.outputText).toContain(
      `inlineSingleNumber: { required: true, enum: [42] }`
    );
    expect(result.outputText).toContain(
      `optionalSingle: { required: false, enum: ["red"] }`
    );
    expect(result.outputText).toContain(
      `nullableSingle: { required: true, nullable: true, enum: ["red"] }`
    );
    expect(result.outputText).not.toContain(`type: () => String`);
  });

  it('should emit an enum array for a member of a multi-member enum', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'enum-member.dto.ts';
    const enumMemberDtoText = `
      export enum Color { Red = 'red', Blue = 'blue' }
      export enum Level { Only = 'only' }
      export enum Merged { First = 'first' }
      export enum Merged { Second = 'second' }
      export class EnumMemberDto {
        kind: Color.Red;
        kinds: Color.Red[];
        level: Level.Only;
        merged: Merged.First;
      }
    `;
    const host = ts.createCompilerHost(options);
    const getSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === filename
        ? ts.createSourceFile(name, enumMemberDtoText, languageVersion)
        : getSourceFile(name, languageVersion, ...rest);
    const program = ts.createProgram([filename], options, host);

    const result = ts.transpileModule(enumMemberDtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [
          before({ autoFillEnumName: true, classValidatorShim: false }, program)
        ]
      }
    });

    expect(result.outputText).toContain(
      `kind: { required: true, type: () => String, enum: [require("./enum-member.dto").Color.Red] }`
    );
    expect(result.outputText).toContain(
      `kinds: { required: true, type: () => [String], enum: [require("./enum-member.dto").Color.Red], isArray: true }`
    );
    expect(result.outputText).toContain(
      `level: { required: true, type: () => String, enum: require("./enum-member.dto").Level, enumName: "Level" }`
    );
    expect(result.outputText).toContain(
      `merged: { required: true, type: () => String, enum: [require("./enum-member.dto").Merged.First] }`
    );
  });

  it('should emit IsIn enum metadata for literal union properties that fall back to Object', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'literal-union-is-in.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      import { IsIn } from 'class-validator';

      type Hoge = 'a' | 1;

      export class LiteralUnionIsInDto {
        @IsIn(['a', 1])
        gender!: Hoge;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ classValidatorShim: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `gender: { required: true, type: () => Object, enum: ['a', 1] }`
    );
  });

  it('should handle decorators that use namepsace imports', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'decorator-with-namespace-import.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      import * as class_validator from 'class-validator';

      export class HasNamespaceImportDecoratorDto {
        @class_validator.IsIn(["red", "green", "blue"])
        color: string;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ classValidatorShim: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `color: { required: true, type: () => String, enum: ["red", "green", "blue"] }`
    );
  });

  it('should handle decorators imported under another name', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'decorator-with-renamed-import.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      import { ApiHideProperty as Hide } from '@nestjs/swagger';
      import { Exclude as Hidden, Expose as Shown } from 'class-transformer';

      export class HasRenamedImportDecoratorDto {
        id: number;
        @Hidden()
        passwordHash: string;
        @Hide()
        internalNotes: string;
        @Shown()
        @Hidden()
        conflicting: string;
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ classTransformerShim: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `return { id: { required: true, type: () => Number } };`
    );
  });

  it('should reference types in a folder with non-ASCII characters', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'José/项目/cat.dto.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const dtoText = `
      export enum Status { Active = 'active', Adopted = 'adopted' }
      export class OwnerDto { name: string; }
      export class CatDto {
        status: Status;
        owners: OwnerDto[];
      }
    `;

    const result = ts.transpileModule(dtoText, {
      compilerOptions: options,
      fileName: filename,
      transformers: { before: [before({}, fakeProgram)] }
    });

    expect(result.outputText).toContain(
      'status: { required: true, enum: require("./cat.dto").Status }'
    );
    expect(result.outputText).toContain(
      'owners: { required: true, type: () => [require("./cat.dto").OwnerDto] }'
    );
  });
});
