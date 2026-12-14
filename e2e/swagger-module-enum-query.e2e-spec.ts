import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ApiQuery, DocumentBuilder, SwaggerModule } from '../lib/index.js';

describe('SwaggerModule enum query parameters', () => {
  @Controller('reports')
  class ReportsController {
    @Get()
    @ApiQuery({
      name: 'format',
      enum: ['pdf', 'csv'],
      enumName: 'ReportFormat',
      isArray: true,
      schema: { type: 'array', minItems: 1, uniqueItems: true }
    })
    list() {}

    @Get('ready')
    @ApiQuery({
      name: 'status',
      enum: ['ok', 'ready', 'pending'],
      enumName: 'ReportStatus',
      isArray: true,
      minLength: 5,
      minItems: 1
    })
    @ApiQuery({
      name: 'inlineStatus',
      enum: ['ok', 'ready', 'pending'],
      isArray: true,
      minLength: 5
    })
    ready() {}
  }

  @Module({ controllers: [ReportsController] })
  class AppModule {}

  it('keeps array constraints when referencing a named enum', async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    try {
      await app.init();
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build()
      );

      expect(document.paths['/reports'].get.parameters).toEqual([
        expect.objectContaining({
          name: 'format',
          schema: {
            type: 'array',
            minItems: 1,
            uniqueItems: true,
            items: { $ref: '#/components/schemas/ReportFormat' }
          }
        })
      ]);
      expect(document.components.schemas.ReportFormat).toEqual({
        type: 'string',
        enum: ['pdf', 'csv']
      });
    } finally {
      await app.close();
    }
  });

  it('applies string constraints to enum items without narrowing the shared enum', async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    try {
      await app.init();
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build()
      );

      expect(document.paths['/reports/ready'].get.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'status',
            schema: {
              type: 'array',
              minItems: 1,
              items: {
                minLength: 5,
                allOf: [{ $ref: '#/components/schemas/ReportStatus' }]
              }
            }
          }),
          expect.objectContaining({
            name: 'inlineStatus',
            schema: {
              type: 'array',
              items: {
                type: 'string',
                enum: ['ok', 'ready', 'pending'],
                minLength: 5
              }
            }
          })
        ])
      );
      expect(document.components.schemas.ReportStatus).toEqual({
        type: 'string',
        enum: ['ok', 'ready', 'pending']
      });
    } finally {
      await app.close();
    }
  });
});
