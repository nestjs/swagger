import { Controller, Get, Module, Post, Query } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  ApiBody,
  ApiOperation,
  ApiProperty,
  ApiQuery,
  ApiResponse,
  DocumentBuilder,
  SwaggerModule
} from '../lib/index.js';

describe('SwaggerModule excludeDynamicDefaults', () => {
  const date = new Date('2025-01-01');
  const dateSchema = { type: 'string', default: date } as any;

  class ListQueryDto {
    @ApiProperty({ default: new Date('2025-01-01') })
    since: Date;

    @ApiProperty({ default: 10 })
    limit: number;
  }

  @Controller('cats')
  class CatsController {
    @Get()
    findAll(@Query() query: ListQueryDto) {}

    @Get('until')
    @ApiQuery({
      name: 'until',
      schema: { type: 'string', default: new Date('2025-01-01') }
    })
    findUntil() {}

    @Get('content')
    @ApiQuery({
      name: 'filter',
      content: { 'application/json': { schema: dateSchema } }
    } as any)
    findWithContent() {}

    @Post()
    @ApiBody({
      schema: {
        type: 'object',
        properties: {
          since: dateSchema,
          limit: { type: 'number', default: 10 }
        }
      }
    })
    @ApiResponse({
      status: 201,
      schema: { type: 'object', properties: { since: dateSchema } }
    })
    create() {}

    @Post('content')
    @ApiOperation({
      requestBody: { content: { 'application/json': { schema: dateSchema } } }
    })
    @ApiResponse({
      status: 201,
      content: { 'application/json': { schema: dateSchema } }
    })
    createWithContent() {}

    @Get('headers')
    @ApiResponse({
      status: 200,
      headers: { 'x-since': { schema: dateSchema } }
    })
    findWithHeaders() {}
  }

  class ReportOptionsDto {
    @ApiProperty({
      type: 'object',
      properties: { since: { type: 'string', format: 'date-time' } },
      default: { since: date }
    })
    window: { since: Date };

    @ApiProperty({
      type: 'array',
      items: { type: 'string', format: 'date-time' },
      default: [date]
    })
    checkpoints: Date[];

    @ApiProperty({
      type: 'object',
      properties: { zones: { type: 'array', items: { type: 'string' } } },
      default: { zones: ['UTC'] }
    })
    preferences: { zones: string[] };
  }

  @Controller('reports')
  class ReportsController {
    @Post()
    @ApiBody({ type: ReportOptionsDto })
    create() {}
  }

  @Module({ controllers: [CatsController, ReportsController] })
  class AppModule {}

  const config = new DocumentBuilder().setTitle('t').setVersion('1').build();
  const schemaOf = (document: any, path: string, name: string) =>
    document.paths[path].get.parameters.find((p: any) => p.name === name)
      .schema;
  const bodySchemaOf = (document: any, path: string) =>
    document.paths[path].post.requestBody.content['application/json'].schema;
  const responseSchemaOf = (document: any, path: string) =>
    document.paths[path].post.responses['201'].content['application/json']
      .schema;
  const parameterContentSchemaOf = (document: any) =>
    document.paths['/cats/content'].get.parameters[0].content[
      'application/json'
    ].schema;
  const responseHeaderSchemaOf = (document: any) =>
    document.paths['/cats/headers'].get.responses['200'].headers['x-since']
      .schema;

  it('strips dynamic defaults from query parameters', async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    await app.init();

    const document = SwaggerModule.createDocument(app, config, {
      excludeDynamicDefaults: true
    });

    expect(schemaOf(document, '/cats', 'since')).not.toHaveProperty('default');
    expect(schemaOf(document, '/cats', 'limit').default).toBe(10);
    expect(schemaOf(document, '/cats/until', 'until')).not.toHaveProperty(
      'default'
    );

    // The decorator metadata is left untouched for later documents.
    const unfiltered = SwaggerModule.createDocument(app, config);
    expect(schemaOf(unfiltered, '/cats', 'since').default).toEqual(date);
    expect(schemaOf(unfiltered, '/cats/until', 'until').default).toEqual(date);

    await app.close();
  });

  it('strips dynamic defaults from inline body and response schemas', async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    await app.init();

    const document = SwaggerModule.createDocument(app, config, {
      excludeDynamicDefaults: true
    });

    const body = bodySchemaOf(document, '/cats');
    expect(body.properties.since).not.toHaveProperty('default');
    expect(body.properties.limit.default).toBe(10);
    expect(
      responseSchemaOf(document, '/cats').properties.since
    ).not.toHaveProperty('default');
    expect(bodySchemaOf(document, '/cats/content')).not.toHaveProperty(
      'default'
    );
    expect(responseSchemaOf(document, '/cats/content')).not.toHaveProperty(
      'default'
    );
    expect(responseHeaderSchemaOf(document)).not.toHaveProperty('default');
    expect(parameterContentSchemaOf(document)).not.toHaveProperty('default');

    // The decorator metadata is left untouched for later documents.
    const unfiltered = SwaggerModule.createDocument(app, config);
    expect(bodySchemaOf(unfiltered, '/cats').properties.since.default).toEqual(
      date
    );
    expect(
      responseSchemaOf(unfiltered, '/cats').properties.since.default
    ).toEqual(date);
    expect(bodySchemaOf(unfiltered, '/cats/content').default).toEqual(date);
    expect(responseSchemaOf(unfiltered, '/cats/content').default).toEqual(date);
    expect(responseHeaderSchemaOf(unfiltered).default).toEqual(date);
    expect(parameterContentSchemaOf(unfiltered).default).toEqual(date);

    await app.close();
  });

  it('strips dynamic defaults inside objects and arrays but keeps literals', async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    try {
      await app.init();
      const configForReport = new DocumentBuilder().build();
      const filtered = SwaggerModule.createDocument(app, configForReport, {
        excludeDynamicDefaults: true
      });
      const unfiltered = SwaggerModule.createDocument(app, configForReport);
      const propertiesOf = (document: any) =>
        document.components.schemas.ReportOptionsDto.properties;
      const filteredProperties = propertiesOf(filtered);
      const originalProperties = propertiesOf(unfiltered);

      expect(filteredProperties.window).not.toHaveProperty('default');
      expect(filteredProperties.checkpoints).not.toHaveProperty('default');
      expect(filteredProperties.preferences.default).toEqual({
        zones: ['UTC']
      });
      expect(originalProperties.window.default).toEqual({ since: date });
      expect(originalProperties.checkpoints.default).toEqual([date]);
    } finally {
      await app.close();
    }
  });
});
