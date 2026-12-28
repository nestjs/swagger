import { Controller, Get, Param } from '@nestjs/common';

@Controller({
  version: ['1', '2']
})
export class FastifyController {
  @Get('fastify::colon::another/:prop')
  withColons(): string {
    return 'Hello world!';
  }

  @Get('/example/:file(^\\d+).png')
  withRegexp(): string {
    return 'Hello world!';
  }

  @Get('/regexps/:id(\\d+)')
  withRegexpWithoutAnchor(@Param('id') id: string): string {
    return id;
  }

  @Get('/regexps/:kind(^(cats|dogs)$)/kind')
  withNestedRegexp(@Param('kind') kind: string): string {
    return kind;
  }

  @Get('/regexps/at/:hour(^\\d{2})h:minute(^\\d{2})m')
  withRegexpsBeforeText(
    @Param('hour') hour: string,
    @Param('minute') minute: string
  ): string {
    return `${hour}:${minute}`;
  }

  @Get('/optional/:id?')
  withOptionalParam(@Param('id') id?: string): string {
    return id ?? 'none';
  }
}
