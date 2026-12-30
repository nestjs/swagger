import * as ts from 'typescript';
import { before } from '../../lib/plugin/compiler-plugin';
import {
  appControllerText,
  appControllerTextTranspiled
} from './fixtures/app.controller';
import {
  appControllerApiResponseText,
  appControllerApiResponseTextTranspiled
} from './fixtures/app.controller-api-response';
import {
  appControllerApiResponseErrorText,
  appControllerApiResponseErrorTextTranspiled
} from './fixtures/app.controller-api-response-error';
import {
  appControllerWithTabsText,
  appControllerWithTabsTextTranspiled
} from './fixtures/app.controller-tabs';
import {
  appControllerOptionalQueryText,
  appControllerOptionalQueryTextTranspiled
} from './fixtures/app.controller-optional-query';
import {
  appControllerParamDescriptionText,
  appControllerParamDescriptionTextTranspiled,
  appControllerParamDescriptionNoIntrospectTranspiled
} from './fixtures/app.controller-param-description';
import {
  appControllerWithoutModifiersText,
  appControllerWithoutModifiersTextTranspiled
} from './fixtures/app.controller-without-modifiers';
import {
  appControllerThrowsQuotesText,
  appControllerThrowsQuotesTextTranspiled
} from './fixtures/app.controller-throws-quotes';
import {
  appControllerThrowsMultilineText,
  appControllerThrowsMultilineTextTranspiled
} from './fixtures/app.controller-throws-multiline';
import {
  appControllerApiOperationDedupeText,
  appControllerApiOperationDedupeTextTranspiled
} from './fixtures/app.controller-api-operation-dedupe';
import {
  appControllerApiOperationArgsText,
  appControllerApiOperationArgsTextTranspiled
} from './fixtures/app.controller-api-operation-args';
import {
  appControllerApiOperationTagsText,
  appControllerApiOperationTagsTextTranspiled
} from './fixtures/app.controller-api-operation-tags';
import {
  appControllerPromisePrefixText,
  appControllerPromisePrefixTextTranspiled
} from './fixtures/app.controller-promise-prefix';
import {
  appControllerParamEnumText,
  appControllerParamEnumTextTranspiled
} from './fixtures/app.controller-param-enum';
import { appControllerTemporalText } from './fixtures/app.controller-temporal';
import {
  appControllerRedirectText,
  appControllerRedirectTextTranspiled
} from './fixtures/app.controller-redirect';

describe('Controller methods', () => {
  it('should add response based on the return value (spaces)', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(appControllerTextTranspiled);
  });

  it('should add response based on the return value (tabs)', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerWithTabsText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(appControllerWithTabsTextTranspiled);
  });

  it('should not add a default response when explicit Api*Response decorator is present (issue #1639)', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerApiResponseText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(appControllerApiResponseTextTranspiled);
  });

  it('should mark optional @Query parameters as required: false (issue #30)', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerOptionalQueryText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(appControllerOptionalQueryTextTranspiled);
  });

  it('should infer @ApiQuery/@ApiParam descriptions from JSDoc @param tags (issue #2784)', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerParamDescriptionText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(
      appControllerParamDescriptionTextTranspiled
    );
  });

  it('should not infer @param descriptions when introspectComments is disabled (issue #2784)', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerParamDescriptionText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: false }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(
      appControllerParamDescriptionNoIntrospectTranspiled
    );
  });

  it('should still auto-infer the default 2xx response when only error @Api*Response decorators are present (issue #3862)', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerApiResponseErrorText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(
      appControllerApiResponseErrorTextTranspiled
    );
  });

  it('should auto-infer the default 2xx response for enum error statuses', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);
    const source = `import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';

@Controller('example')
export class AppController {
  @Get()
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Bad request' })
  get(): string {
    return 'ok';
  }
}`;

    const result = ts.transpileModule(source, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toContain(
      'openapi.ApiResponse({ status: 200, type: String })'
    );
    expect(result.outputText).toContain(
      'ApiResponse)({ status: common_1.HttpStatus.BAD_REQUEST'
    );
  });

  it('should not auto-infer a response when an enum success status is explicit', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);
    const source = `import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';

@Controller('example')
export class AppController {
  @Get()
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Created' })
  get(): string {
    return 'ok';
  }
}`;

    const result = ts.transpileModule(source, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).not.toContain(
      'openapi.ApiResponse({ status: 200, type: String })'
    );
  });

  it('should add response based on the return value (without modifiers)', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerWithoutModifiersText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(
      appControllerWithoutModifiersTextTranspiled
    );
  });

  it('should emit a valid string literal for @throws descriptions that contain quotes', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerThrowsQuotesText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(appControllerThrowsQuotesTextTranspiled);
  });

  it('should read multi-line and next-line @throws descriptions', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerThrowsMultilineText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(
      appControllerThrowsMultilineTextTranspiled
    );
  });

  it('should not emit duplicate keys when user has supplied controllerKeyOfComment already', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerApiOperationDedupeText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(
      appControllerApiOperationDedupeTextTranspiled
    );
  });

  it('should keep variable, spread and extra @ApiOperation arguments', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerApiOperationArgsText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(
      appControllerApiOperationArgsTextTranspiled
    );
  });

  it('should not unwrap user-defined classes whose names end with Promise/Observable', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerPromisePrefixText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: false }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(appControllerPromisePrefixTextTranspiled);
  });

  it('should add the status code of @Redirect() without a response type', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerRedirectText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: false }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(appControllerRedirectTextTranspiled);
  });

  it('should emit @ApiParam({ enum }) for @Param with a literal-union type', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerParamEnumText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(appControllerParamEnumTextTranspiled);
  });

  it('should emit @ApiParam({ enum }) for @Param with a union of enum members', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const controllerText = `
      import { Controller, Get, Param } from '@nestjs/common';

      enum Status { Active = 'active', Paused = 'paused', Deleted = 'deleted' }

      @Controller('items')
      export class AppController {
        @Get(':status')
        find(@Param('status') status: Status.Active | Status.Paused): string {
          return status;
        }
      }
    `;
    const host = ts.createCompilerHost(options);
    const getSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === filename
        ? ts.createSourceFile(name, controllerText, languageVersion)
        : getSourceFile(name, languageVersion, ...rest);
    const program = ts.createProgram([filename], options, host);

    const result = ts.transpileModule(controllerText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, program)]
      }
    });

    expect(result.outputText).toContain(
      `openapi.ApiParam({ name: "status", enum: ["active", "paused"] })`
    );
  });

  it('should keep @deprecated and @remarks on methods without a summary', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerApiOperationTagsText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });
    expect(result.outputText).toEqual(
      appControllerApiOperationTagsTextTranspiled
    );
  });

  it('should read the JSDoc comment that follows other leading comments', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const controllerText = `
      import { Controller, Delete, Get } from '@nestjs/common';

      @Controller('cats')
      export class AppController {
        // list endpoint
        /** List the cats */
        @Get()
        findAll(): string[] {
          return [];
        }

        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        /**
         * Delete a cat
         * @throws {404} Not found
         */
        @Delete(':id')
        remove(): void {}
      }
    `;

    const result = ts.transpileModule(controllerText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `openapi.ApiOperation({ summary: "List the cats" })`
    );
    expect(result.outputText).toContain(
      `openapi.ApiOperation({ summary: "Delete a cat" })`
    );
    expect(result.outputText).toContain(
      `openapi.ApiResponse({ status: 404, description: "Not found" })`
    );
  });

  it('should keep the @ApiOperation decorators it does not add the comment to', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const controllerText = `
      import { Controller, Post } from '@nestjs/common';
      import { ApiOperation } from '@nestjs/swagger';

      const PayoutScope = { security: [{ oauth2: ['payouts:write'] }] };

      @Controller('payouts')
      export class AppController {
        /** Sends a payout */
        @Post()
        @ApiOperation({ operationId: 'createPayout' })
        @ApiOperation(PayoutScope)
        create(): void {}
      }
    `;

    const result = ts.transpileModule(controllerText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `(0, swagger_1.ApiOperation)({ summary: "Sends a payout", operationId: 'createPayout' })`
    );
    expect(result.outputText).toContain(
      '(0, swagger_1.ApiOperation)(PayoutScope)'
    );
  });

  it('should emit negative members of numeric literal union params', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const controllerText = `
      import { Controller, Get, Param } from '@nestjs/common';

      class Item {}

      @Controller('items')
      export class AppController {
        /** Find items in one direction */
        @Get(':dir')
        findByDirection(@Param('dir') dir: -1 | 1): Item[] {
          return [];
        }
      }
    `;

    const result = ts.transpileModule(controllerText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({ introspectComments: true }, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `openapi.ApiParam({ name: "dir", enum: [1, -1] })`
    );
    expect(result.outputText).toContain(
      `openapi.ApiOperation({ summary: "Find items in one direction" })`
    );
    expect(result.outputText).toContain(
      `openapi.ApiResponse({ status: 200, type: [Item] })`
    );
  });

  it('should add the response type of a return type that can be null', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true,
      strict: true
    };
    const filename = 'cats.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);
    const controllerText = `
      import { Controller, Get } from '@nestjs/common';

      export class Cat {
        name: string;
      }

      @Controller('cats')
      export class CatsController {
        @Get(':id')
        findOne(): Promise<Cat | null> {
          return Promise.resolve(null);
        }

        @Get()
        findAll(): Promise<Cat[] | null> {
          return Promise.resolve(null);
        }

        @Get('first')
        findFirst(): Cat | null | undefined {
          return undefined;
        }
      }
    `;

    const result = ts.transpileModule(controllerText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });

    expect(result.outputText).toContain(
      `openapi.ApiResponse({ status: 200, type: require("./cats.controller").Cat })\n], CatsController.prototype, "findOne"`
    );
    expect(result.outputText).toContain(
      `openapi.ApiResponse({ status: 200, type: [require("./cats.controller").Cat] })\n], CatsController.prototype, "findAll"`
    );
    expect(result.outputText).toContain(
      `openapi.ApiResponse({ status: 200, type: require("./cats.controller").Cat })\n], CatsController.prototype, "findFirst"`
    );
  });

  it('should resolve Temporal response types to Object when the runtime has no global Temporal', () => {
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      newLine: ts.NewLineKind.LineFeed,
      noEmitHelpers: true,
      experimentalDecorators: true
    };
    const filename = 'app.controller.ts';
    const fakeProgram = ts.createProgram([filename], options);

    const result = ts.transpileModule(appControllerTemporalText, {
      compilerOptions: options,
      fileName: filename,
      transformers: {
        before: [before({}, fakeProgram)]
      }
    });

    // `@ApiResponse()` arguments are evaluated when the module loads. Runs the
    // emitted module with `Temporal` bound to the given value, so the global
    // (present or not in this Node.js version) plays no part.
    const loadResponseTypes = (temporal: unknown) => {
      const types: unknown[] = [];
      const decorator = () => () => undefined;
      const modules: Record<string, unknown> = {
        '@nestjs/common': { Controller: decorator, Get: decorator },
        '@nestjs/swagger': {
          ApiResponse: (response: { type: unknown }) => {
            types.push(response.type);
            return () => undefined;
          }
        }
      };
      new Function(
        'exports',
        'require',
        '__decorate',
        'Temporal',
        result.outputText
      )(
        {},
        (id: string) => modules[id],
        () => undefined,
        temporal
      );
      return types;
    };

    expect(loadResponseTypes(undefined)).toEqual([[Object], Object]);

    const Temporal = {
      Instant: class Instant {},
      PlainDate: class PlainDate {}
    };
    expect(loadResponseTypes(Temporal)).toEqual([
      [Temporal.PlainDate],
      Temporal.Instant
    ]);

    expect(result.outputText).toContain(
      'openapi.ApiResponse({ status: 200, type: [typeof Temporal !== "undefined" ? Temporal.PlainDate : Object] })'
    );
    expect(result.outputText).toContain(
      'openapi.ApiResponse({ status: 200, type: typeof Temporal !== "undefined" ? Temporal.Instant : Object })'
    );
  });
});
