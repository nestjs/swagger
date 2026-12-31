export const appControllerOptionalHeaderText = `import { Controller, Get, Headers } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';

@Controller('cats')
export class AppController {
  /**
   * @param tenant The tenant
   */
  @Get()
  async findWithOptional(
    @Headers('x-request-id') requestId?: string,
    @Headers('x-limit') limit: number = 10,
    @Headers('x-debug') debug: boolean | undefined,
    @Headers('x-tenant') tenant: string,
    @Headers('x-region') region: string,
    @Headers('x-tags') tags?: string[],
    @Headers('x-size') size?: bigint,
  ): Promise<void> {}

  @ApiHeader({ name: 'X-Request-Id', description: 'explicit', required: true })
  @Get()
  async findPreservingExplicit(
    @Headers('x-request-id') requestId?: string,
    @Headers('x-trace') trace?: string,
  ): Promise<void> {}

  @Get()
  async findWithAllHeaders(@Headers() headers?: any): Promise<void> {}
}`;

export const appControllerOptionalHeaderTextTranspiled = `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppController = void 0;
const openapi = require("@nestjs/swagger");
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
let AppController = class AppController {
    /**
     * @param tenant The tenant
     */
    async findWithOptional(requestId, limit = 10, debug, tenant, region, tags, size) { }
    async findPreservingExplicit(requestId, trace) { }
    async findWithAllHeaders(headers) { }
};
exports.AppController = AppController;
__decorate([
    openapi.ApiHeader({ name: "x-request-id", required: false }),
    openapi.ApiHeader({ name: "x-limit", required: false, schema: { type: "number" } }),
    openapi.ApiHeader({ name: "x-debug", required: false, schema: { type: "boolean" } }),
    openapi.ApiHeader({ name: "x-tenant", required: true, description: "The tenant" }),
    openapi.ApiHeader({ name: "x-size", required: false, schema: { type: "integer" } }),
    (0, common_1.Get)(),
    openapi.ApiResponse({ status: 200 }),
    __param(0, (0, common_1.Headers)('x-request-id')),
    __param(1, (0, common_1.Headers)('x-limit')),
    __param(2, (0, common_1.Headers)('x-debug')),
    __param(3, (0, common_1.Headers)('x-tenant')),
    __param(4, (0, common_1.Headers)('x-region')),
    __param(5, (0, common_1.Headers)('x-tags')),
    __param(6, (0, common_1.Headers)('x-size'))
], AppController.prototype, "findWithOptional", null);
__decorate([
    openapi.ApiHeader({ name: "x-trace", required: false }),
    (0, swagger_1.ApiHeader)({ name: 'X-Request-Id', description: 'explicit', required: true }),
    (0, common_1.Get)(),
    openapi.ApiResponse({ status: 200 }),
    __param(0, (0, common_1.Headers)('x-request-id')),
    __param(1, (0, common_1.Headers)('x-trace'))
], AppController.prototype, "findPreservingExplicit", null);
__decorate([
    (0, common_1.Get)(),
    openapi.ApiResponse({ status: 200 }),
    __param(0, (0, common_1.Headers)())
], AppController.prototype, "findWithAllHeaders", null);
exports.AppController = AppController = __decorate([
    (0, common_1.Controller)('cats')
], AppController);
`;
