export const appControllerRedirectText = `import { Controller, Get, HttpCode, HttpStatus, Post, Query, Redirect } from '@nestjs/common';

@Controller('links')
export class AppController {
  @Get('docs')
  @Redirect('https://docs.nestjs.com')
  docs() {}

  @Get('moved')
  @Redirect('/new', HttpStatus.MOVED_PERMANENTLY)
  moved() {}

  @Get('next')
  @Redirect()
  next(@Query('to') to: string): { url: string } {
    return { url: to };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Redirect('/home', 303)
  login() {}
}`;

export const appControllerRedirectTextTranspiled = `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppController = void 0;
const openapi = require("@nestjs/swagger");
const common_1 = require("@nestjs/common");
let AppController = class AppController {
    docs() { }
    moved() { }
    next(to) {
        return { url: to };
    }
    login() { }
};
exports.AppController = AppController;
__decorate([
    (0, common_1.Get)('docs'),
    (0, common_1.Redirect)('https://docs.nestjs.com'),
    openapi.ApiResponse({ status: 302 })
], AppController.prototype, "docs", null);
__decorate([
    (0, common_1.Get)('moved'),
    (0, common_1.Redirect)('/new', common_1.HttpStatus.MOVED_PERMANENTLY),
    openapi.ApiResponse({ status: common_1.HttpStatus.MOVED_PERMANENTLY })
], AppController.prototype, "moved", null);
__decorate([
    (0, common_1.Get)('next'),
    (0, common_1.Redirect)(),
    openapi.ApiResponse({ status: 302 }),
    __param(0, (0, common_1.Query)('to'))
], AppController.prototype, "next", null);
__decorate([
    (0, common_1.Post)('login'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, common_1.Redirect)('/home', 303),
    openapi.ApiResponse({ status: 303 })
], AppController.prototype, "login", null);
exports.AppController = AppController = __decorate([
    (0, common_1.Controller)('links')
], AppController);
`;
