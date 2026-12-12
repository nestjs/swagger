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
});
