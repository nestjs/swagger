import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import { DECORATORS } from '../../lib/constants';
import {
  ApiAcceptedResponse,
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiDefaultResponse,
  ApiForbiddenResponse,
  ApiFoundResponse,
  ApiGatewayTimeoutResponse,
  ApiGoneResponse,
  ApiInternalServerErrorResponse,
  ApiMethodNotAllowedResponse,
  ApiMovedPermanentlyResponse,
  ApiNoContentResponse,
  ApiNotAcceptableResponse,
  ApiNotFoundResponse,
  ApiNotImplementedResponse,
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
  ApiPaymentRequiredResponse,
  ApiPreconditionFailedResponse,
  ApiRequestTimeoutResponse,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
  ApiUnsupportedMediaTypeResponse
} from '../../lib/decorators';

describe('ApiResponse', () => {
  it('should normalize array responses without changing shared options', () => {
    const options = Object.freeze({
      status: 200,
      type: [String] as [Function]
    });

    @ApiResponse(options)
    class TestController {}

    expect(
      Reflect.getMetadata(DECORATORS.API_RESPONSE, TestController)
    ).toEqual({
      '200': { description: '', type: String, isArray: true }
    });
  });

  it('should not carry isArray over when reusing options for a scalar response', () => {
    const options = { status: 200, type: [String] as [Function] };

    @ApiResponse(options)
    class ListController {}

    @ApiResponse({ ...options, type: Number })
    class CountController {}

    expect(
      Reflect.getMetadata(DECORATORS.API_RESPONSE, ListController)[200].isArray
    ).toBe(true);
    expect(
      Reflect.getMetadata(DECORATORS.API_RESPONSE, CountController)[200].isArray
    ).toBe(false);
  });

  describe('when applied on the method level', () => {
    @Controller('tests/:testId')
    class TestAppController {
      @Get()
      @ApiResponse({ status: 204 })
      public get(@Param('testId') testId: string): string {
        return testId;
      }
    }

    it('should attach metadata to a given method', () => {
      const controller = new TestAppController();
      expect(
        Reflect.hasMetadata(DECORATORS.API_RESPONSE, controller.get)
      ).toBeTruthy();
      expect(
        Reflect.getMetadata(DECORATORS.API_RESPONSE, controller.get)
      ).toEqual({
        '204': { description: '', isArray: undefined, type: undefined }
      });
    });

    it('should attach summary metadata to a given method (OpenAPI 3.2)', () => {
      @Controller('tests/:testId')
      class SummaryController {
        @Get()
        @ApiOkResponse({ summary: 'List of cats', description: 'All cats' })
        public get(@Param('testId') testId: string): string {
          return testId;
        }
      }

      const controller = new SummaryController();
      expect(
        Reflect.getMetadata(DECORATORS.API_RESPONSE, controller.get)
      ).toEqual({
        [HttpStatus.OK]: {
          summary: 'List of cats',
          description: 'All cats',
          isArray: undefined,
          type: undefined
        }
      });
    });

    it.each([
      { decorator: ApiOkResponse, status: HttpStatus.OK },
      { decorator: ApiCreatedResponse, status: HttpStatus.CREATED },
      { decorator: ApiAcceptedResponse, status: HttpStatus.ACCEPTED },
      { decorator: ApiNoContentResponse, status: HttpStatus.NO_CONTENT },
      {
        decorator: ApiMovedPermanentlyResponse,
        status: HttpStatus.MOVED_PERMANENTLY
      },
      { decorator: ApiFoundResponse, status: HttpStatus.FOUND },
      { decorator: ApiBadRequestResponse, status: HttpStatus.BAD_REQUEST },
      { decorator: ApiUnauthorizedResponse, status: HttpStatus.UNAUTHORIZED },
      {
        decorator: ApiTooManyRequestsResponse,
        status: HttpStatus.TOO_MANY_REQUESTS
      },
      { decorator: ApiNotFoundResponse, status: HttpStatus.NOT_FOUND },
      {
        decorator: ApiInternalServerErrorResponse,
        status: HttpStatus.INTERNAL_SERVER_ERROR
      },
      { decorator: ApiBadGatewayResponse, status: HttpStatus.BAD_GATEWAY },
      { decorator: ApiConflictResponse, status: HttpStatus.CONFLICT },
      { decorator: ApiForbiddenResponse, status: HttpStatus.FORBIDDEN },
      {
        decorator: ApiGatewayTimeoutResponse,
        status: HttpStatus.GATEWAY_TIMEOUT
      },
      { decorator: ApiGoneResponse, status: HttpStatus.GONE },
      {
        decorator: ApiMethodNotAllowedResponse,
        status: HttpStatus.METHOD_NOT_ALLOWED
      },
      {
        decorator: ApiNotAcceptableResponse,
        status: HttpStatus.NOT_ACCEPTABLE
      },
      {
        decorator: ApiNotImplementedResponse,
        status: HttpStatus.NOT_IMPLEMENTED
      },
      {
        decorator: ApiPreconditionFailedResponse,
        status: HttpStatus.PRECONDITION_FAILED
      },
      {
        decorator: ApiPayloadTooLargeResponse,
        status: HttpStatus.PAYLOAD_TOO_LARGE
      },
      {
        decorator: ApiPaymentRequiredResponse,
        status: HttpStatus.PAYMENT_REQUIRED
      },
      {
        decorator: ApiRequestTimeoutResponse,
        status: HttpStatus.REQUEST_TIMEOUT
      },
      {
        decorator: ApiServiceUnavailableResponse,
        status: HttpStatus.SERVICE_UNAVAILABLE
      },
      {
        decorator: ApiUnprocessableEntityResponse,
        status: HttpStatus.UNPROCESSABLE_ENTITY
      },
      {
        decorator: ApiUnsupportedMediaTypeResponse,
        status: HttpStatus.UNSUPPORTED_MEDIA_TYPE
      },
      { decorator: ApiDefaultResponse, status: 'default' }
    ] as const)(
      'should not allow to override status of $decorator.name[$status]',
      ({ decorator, status }) => {
        @Controller('tests/:testId')
        class TestAppController {
          @Get()
          @decorator({
            // @ts-expect-error -- Should error if user tries to override status
            status: 2010
          })
          public get(@Param('testId') testId: string): string {
            return testId;
          }
        }

        const controller = new TestAppController();
        expect(
          Reflect.hasMetadata(DECORATORS.API_RESPONSE, controller.get)
        ).toBeTruthy();
        expect(
          Reflect.getMetadata(DECORATORS.API_RESPONSE, controller.get)
        ).toEqual({
          [status]: { description: '', isArray: undefined, type: undefined }
        });
      }
    );
  });

  describe('when the same status code is used multiple times', () => {
    @Controller('tests')
    class TestController {
      @Get()
      @ApiBadRequestResponse({ description: 'email is invalid' })
      @ApiBadRequestResponse({ description: 'password is too short' })
      @ApiBadRequestResponse({ description: 'dto is invalid' })
      public post(): string {
        return 'test';
      }
    }

    it('should merge descriptions with newline separator', () => {
      const controller = new TestController();
      const metadata = Reflect.getMetadata(
        DECORATORS.API_RESPONSE,
        controller.post
      );
      // Decorators are applied bottom-to-top, so the merge order is:
      // dto is invalid → password is too short → email is invalid
      expect(metadata[400].description).toBe(
        'dto is invalid\n\npassword is too short\n\nemail is invalid'
      );
    });

    it('should merge examples from multiple decorators', () => {
      @Controller('tests')
      class ExamplesController {
        @Get()
        @ApiBadRequestResponse({
          description: 'error A',
          examples: { case1: { summary: 'Case 1', value: { msg: 'a' } } }
        })
        @ApiBadRequestResponse({
          description: 'error B',
          examples: { case2: { summary: 'Case 2', value: { msg: 'b' } } }
        })
        public get(): string {
          return 'test';
        }
      }

      const ctrl = new ExamplesController();
      const metadata = Reflect.getMetadata(
        DECORATORS.API_RESPONSE,
        ctrl.get
      );
      expect(metadata[400].examples).toEqual({
        case1: { summary: 'Case 1', value: { msg: 'a' } },
        case2: { summary: 'Case 2', value: { msg: 'b' } }
      });
    });
  });
});
