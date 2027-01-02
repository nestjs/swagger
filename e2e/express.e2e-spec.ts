import { NestFactory } from '@nestjs/core';
import {
  ExpressAdapter,
  NestExpressApplication
} from '@nestjs/platform-express';
import path from 'path';
import request from 'supertest';
import { DocumentBuilder, SwaggerModule } from '../lib/index.js';
import { ApplicationModule } from './src/app.module.js';
import { ExpressController } from './src/express.controller.js';
import SwaggerParser = require('@apidevtools/swagger-parser');

describe('Express Swagger', () => {
  let app: NestExpressApplication;
  let builder: DocumentBuilder;

  beforeEach(async () => {
    app = await NestFactory.create<NestExpressApplication>(
      {
        module: class {},
        imports: [ApplicationModule],
        controllers: [ExpressController]
      },
      new ExpressAdapter(),
      { logger: false }
    );

    builder = new DocumentBuilder()
      .setTitle('Cats example')
      .setDescription('The cats API description')
      .setVersion('1.0')
      .addTag('cats')
      .addBasicAuth()
      .addBearerAuth()
      .addOAuth2()
      .addApiKey()
      .addApiKey({ type: 'apiKey' }, 'key1')
      .addApiKey({ type: 'apiKey' }, 'key2')
      .addCookieAuth()
      .addSecurityRequirements('bearer')
      .addSecurityRequirements({ basic: [], cookie: [] })
      .addGlobalParameters({
        name: 'x-tenant-id',
        in: 'header',
        schema: { type: 'string' }
      });
  });

  it('should produce a valid OpenAPI 3.0 schema', async () => {
    const document = SwaggerModule.createDocument(app, builder.build());
    const doc = JSON.stringify(document, null, 2);

    try {
      const api = await SwaggerParser.validate(document as any);
      console.log(
        'API name: %s, Version: %s',
        api.info.title,
        api.info.version
      );
      expect(api.info.title).toEqual('Cats example');
    } catch (err) {
      console.log(doc);
      expect(err).toBeUndefined();
    }
  });

  it('should fix colons in url', async () => {
    const document = SwaggerModule.createDocument(app, builder.build());
    expect(document.paths['/express:colon:another/{prop}']).toBeDefined();
  });

  it('should setup multiple routes', async () => {
    const document1 = SwaggerModule.createDocument(app, builder.build());
    SwaggerModule.setup('/swagger1', app, document1);

    const document2 = SwaggerModule.createDocument(app, builder.build());
    SwaggerModule.setup('/swagger2', app, document2);

    await app.init();
    expect(app.getHttpAdapter().getInstance()).toBeDefined();
    await app.close();
  });

  describe('served swagger ui', () => {
    const SWAGGER_RELATIVE_URL = '/apidoc';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument, {
        // to showcase that in new implementation u can use custom swagger-ui path. Useful when using e.g. webpack
        customSwaggerUiPath: path.resolve(`./node_modules/swagger-ui-dist`)
      });

      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('content type of served json document should be valid', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-json`
      );

      expect(response.status).toEqual(200);
      expect(Object.keys(response.body).length).toBeGreaterThan(0);
    });

    it('content type of served static should be available', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}/swagger-ui-bundle.js`
      );

      expect(response.status).toEqual(200);
    });
  });

  describe('served swagger ui from a custom path under a nested route', () => {
    const SWAGGER_RELATIVE_URL = '/api/docs';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument, {
        customSwaggerUiPath: path.resolve(`./e2e/public`)
      });

      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should serve custom assets from the route prefix', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}/theme.css`
      );

      expect(response.status).toEqual(200);
    });

    it('should serve custom assets from the slash-ending route prefix', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}/docs/theme.css`
      );

      expect(response.status).toEqual(200);
    });
  });

  describe('disabled Swagger UI but served JSON/YAML definitions', () => {
    const SWAGGER_RELATIVE_URL = '/apidoc';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument, {
        ui: false
      });

      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should serve the JSON definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-json`
      );

      expect(response.status).toEqual(200);
      expect(Object.keys(response.body).length).toBeGreaterThan(0);
    });

    it('should serve the YAML definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-yaml`
      );

      expect(response.status).toEqual(200);
      expect(response.text.length).toBeGreaterThan(0);
    });

    it.each([
      '/apidoc',
      '/apidoc/',
      '/apidoc/swagger-ui-bundle.js',
      '/apidoc/swagger-ui-init.js'
    ])('should not serve "%s"', async (file) => {
      const response = await request(app.getHttpServer()).get(file);

      expect(response.status).toEqual(404);
    });
  });

  describe('disabled Swagger Documents(JSON, YAML) but served Swagger UI', () => {
    const SWAGGER_RELATIVE_URL = '/apidoc';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument, {
        raw: false
      });

      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should not serve the JSON definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-json`
      );

      expect(response.status).toEqual(404);
    });

    it('should not serve the YAML definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-yaml`
      );

      expect(response.status).toEqual(404);
    });

    it.each([SWAGGER_RELATIVE_URL, `${SWAGGER_RELATIVE_URL}/`])(
      'should serve Swagger UI at "%s"',
      async (url) => {
        const response = await request(app.getHttpServer()).get(url);
        expect(response.status).toEqual(200);
      }
    );

    it('should not serve pet store spec', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}/api`
      );

      expect(response.status).toEqual(404);
    });

    it('should not serve the LICENSE file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}/LICENSE`
      );

      expect(response.status).toEqual(404);
      expect(response.text).toContain(
        '{\"message\":\"Not Found\",\"statusCode\":404}'
      );
    });
  });

  describe('disabled Both Swagger UI AND Swagger Documents(JSON, YAML)', () => {
    const SWAGGER_RELATIVE_URL = '/apidoc';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument, {
        ui: false,
        raw: false
      });

      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should not serve the JSON definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-json`
      );

      expect(response.status).toEqual(404);
    });

    it('should not serve the YAML definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-yaml`
      );

      expect(response.status).toEqual(404);
    });

    it.each([SWAGGER_RELATIVE_URL, `${SWAGGER_RELATIVE_URL}/`])(
      'should not serve Swagger UI at "%s"',
      async (url) => {
        const response = await request(app.getHttpServer()).get(url);
        expect(response.status).toEqual(404);
      }
    );
  });

  describe('Serve only JSON definition when raw is ["json"]', () => {
    const SWAGGER_RELATIVE_URL = '/apidoc';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument, {
        raw: ['json']
      });
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should serve only the JSON definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-json`
      );
      expect(response.status).toEqual(200);
      expect(Object.keys(response.body).length).toBeGreaterThan(0);
    });

    it('should not serve the YAML definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-yaml`
      );
      expect(response.status).toEqual(404);
    });

    it.each([SWAGGER_RELATIVE_URL, `${SWAGGER_RELATIVE_URL}/`])(
      'should serve Swagger UI at "%s"',
      async (url) => {
        const response = await request(app.getHttpServer()).get(url);
        expect(response.status).toEqual(200);
      }
    );
  });

  describe('Serve only YAML definition when raw is ["yaml"]', () => {
    const SWAGGER_RELATIVE_URL = '/apidoc';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument, {
        raw: ['yaml']
      });
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should serve only the YAML definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-yaml`
      );
      expect(response.status).toEqual(200);
      expect(response.text.length).toBeGreaterThan(0);
    });

    it('should not serve the JSON definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-json`
      );
      expect(response.status).toEqual(404);
    });

    it.each([SWAGGER_RELATIVE_URL, `${SWAGGER_RELATIVE_URL}/`])(
      'should serve Swagger UI at "%s"',
      async (url) => {
        const response = await request(app.getHttpServer()).get(url);
        expect(response.status).toEqual(200);
      }
    );
  });

  describe('Serve no definitions when raw is an empty array', () => {
    const SWAGGER_RELATIVE_URL = '/apidoc';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument, {
        raw: []
      });
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should not serve the JSON definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-json`
      );
      expect(response.status).toEqual(404);
    });

    it('should not serve the YAML definition file', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}-yaml`
      );
      expect(response.status).toEqual(404);
    });

    it.each([SWAGGER_RELATIVE_URL, `${SWAGGER_RELATIVE_URL}/`])(
      'should serve Swagger UI at "%s"',
      async (url) => {
        const response = await request(app.getHttpServer()).get(url);
        expect(response.status).toEqual(200);
      }
    );
  });

  describe('custom documents endpoints', () => {
    const JSON_CUSTOM_URL = '/apidoc-json';
    const YAML_CUSTOM_URL = '/apidoc-yaml';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup('api', app, swaggerDocument, {
        jsonDocumentUrl: JSON_CUSTOM_URL,
        yamlDocumentUrl: YAML_CUSTOM_URL,
        patchDocumentOnRequest: (req, res, document) => ({
          ...document,
          info: {
            ...document.info,
            description: (req as Record<string, any>).query.description
          }
        })
      });

      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('json document should be server in the custom url', async () => {
      const response = await request(app.getHttpServer()).get(JSON_CUSTOM_URL);

      expect(response.status).toEqual(200);
      expect(Object.keys(response.body).length).toBeGreaterThan(0);
    });

    it('patched JSON document should be served', async () => {
      const response = await request(app.getHttpServer()).get(
        `${JSON_CUSTOM_URL}?description=My%20custom%20description`
      );

      expect(response.body.info.description).toBe('My custom description');
    });

    it('yaml document should be served in the custom url', async () => {
      const response = await request(app.getHttpServer()).get(YAML_CUSTOM_URL);

      expect(response.status).toEqual(200);
      expect(response.text.length).toBeGreaterThan(0);
    });

    it('patched YAML document should be served', async () => {
      const response = await request(app.getHttpServer()).get(
        `${YAML_CUSTOM_URL}?description=My%20custom%20description`
      );
      expect(response.text).toContain('My custom description');
    });
  });

  describe('async patchDocumentOnRequest', () => {
    const JSON_CUSTOM_URL = '/async-apidoc-json';
    const YAML_CUSTOM_URL = '/async-apidoc-yaml';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup('async-api', app, swaggerDocument, {
        jsonDocumentUrl: JSON_CUSTOM_URL,
        yamlDocumentUrl: YAML_CUSTOM_URL,
        patchDocumentOnRequest: async (req, res, document) => {
          // Simulate async work (e.g. fetching tenant config from a database)
          const description = await Promise.resolve(
            (req as Record<string, any>).query.description
          );
          return {
            ...document,
            info: { ...document.info, description }
          };
        }
      });

      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('async patched JSON document should be served', async () => {
      const response = await request(app.getHttpServer()).get(
        `${JSON_CUSTOM_URL}?description=Async%20description`
      );
      expect(response.body.info.description).toBe('Async description');
    });

    it('async patched YAML document should be served', async () => {
      const response = await request(app.getHttpServer()).get(
        `${YAML_CUSTOM_URL}?description=Async%20description`
      );
      expect(response.text).toContain('Async description');
    });

    it('async patched swagger-ui-init.js should be served', async () => {
      const response = await request(app.getHttpServer()).get(
        `/async-api/swagger-ui-init.js?description=Async%20UI%20description`
      );
      expect(response.text).toContain('"description": "Async UI description"');
    });

    it('sync patchDocumentOnRequest still works (backwards compatibility)', async () => {
      const app2 = await NestFactory.create<NestExpressApplication>(
        ApplicationModule,
        new ExpressAdapter(),
        { logger: false }
      );
      const doc = SwaggerModule.createDocument(app2, builder.build());
      SwaggerModule.setup('compat-api', app2, doc, {
        jsonDocumentUrl: '/compat-json',
        patchDocumentOnRequest: (req, _res, document) => ({
          ...document,
          info: {
            ...document.info,
            description: (req as Record<string, any>).query.description
          }
        })
      });
      await app2.init();

      const response = await request(app2.getHttpServer()).get(
        '/compat-json?description=Sync%20description'
      );
      await app2.close();
      expect(response.body.info.description).toBe('Sync description');
    });
  });

  describe('custom documents endpoints with global prefix', () => {
    let appGlobalPrefix: NestExpressApplication;

    const GLOBAL_PREFIX = '/v1';
    const JSON_CUSTOM_URL = '/apidoc-json';
    const YAML_CUSTOM_URL = '/apidoc-yaml';

    beforeEach(async () => {
      appGlobalPrefix = await NestFactory.create<NestExpressApplication>(
        ApplicationModule,
        new ExpressAdapter(),
        { logger: false }
      );
      appGlobalPrefix.setGlobalPrefix(GLOBAL_PREFIX);

      const swaggerDocument = SwaggerModule.createDocument(
        appGlobalPrefix,
        builder.build()
      );
      SwaggerModule.setup('api', appGlobalPrefix, swaggerDocument, {
        useGlobalPrefix: true,
        jsonDocumentUrl: JSON_CUSTOM_URL,
        yamlDocumentUrl: YAML_CUSTOM_URL
      });

      await appGlobalPrefix.init();
    });

    afterEach(async () => {
      await appGlobalPrefix.close();
    });

    it('json document should be server in the custom url', async () => {
      const response = await request(appGlobalPrefix.getHttpServer()).get(
        `${GLOBAL_PREFIX}${JSON_CUSTOM_URL}`
      );

      expect(response.status).toEqual(200);
      expect(Object.keys(response.body).length).toBeGreaterThan(0);
    });

    it('yaml document should be server in the custom url', async () => {
      const response = await request(appGlobalPrefix.getHttpServer()).get(
        `${GLOBAL_PREFIX}${YAML_CUSTOM_URL}`
      );

      expect(response.status).toEqual(200);
      expect(response.text.length).toBeGreaterThan(0);
    });
  });

  describe('API tags', () => {
    it('should auto generate tags for controllers', async () => {
      const document = SwaggerModule.createDocument(app, builder.build());
      const doc = JSON.stringify(document, null, 2);

      try {
        const api = await SwaggerParser.validate(document as any);
        const postPath = api.paths['/'].get;
        expect(postPath.tags).toEqual(['App']);
      } catch (err) {
        console.log(doc);
        expect(err).toBeUndefined();
      }
    });
  });

  describe('setup path with a trailing slash', () => {
    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup('apidoc/', app, swaggerDocument);
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should serve the UI like a path without the slash', async () => {
      const response = await request(app.getHttpServer()).get('/apidoc');
      expect(response.status).toEqual(200);
      expect(response.text).toContain('href="./apidoc/swagger-ui.css"');
    });

    it.each(['/apidoc/index.html', '/apidoc-json', '/apidoc-yaml'])(
      'should serve %s',
      async (url) => {
        const response = await request(app.getHttpServer()).get(url);
        expect(response.status).toEqual(200);
      }
    );
  });

  describe('trailing slash static asset loading', () => {
    const SWAGGER_RELATIVE_URL = '/apidoc';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );
      SwaggerModule.setup(SWAGGER_RELATIVE_URL, app, swaggerDocument);
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should serve HTML with baseUrl "./apidoc/" when accessed without trailing slash', async () => {
      const response = await request(app.getHttpServer()).get(
        SWAGGER_RELATIVE_URL
      );
      expect(response.status).toEqual(200);
      expect(response.text).toContain('href="./apidoc/swagger-ui.css"');
    });

    it('should serve HTML with baseUrl "./" when accessed with trailing slash', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}/`
      );
      expect(response.status).toEqual(200);
      expect(response.text).toContain('href="./swagger-ui.css"');
    });

    it('should serve HTML with baseUrl "./" when accessed through index.html', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}/index.html`
      );
      expect(response.status).toEqual(200);
      expect(response.text).toContain('href="./swagger-ui.css"');
    });

    it('should serve HTML with baseUrl "./" when accessed with trailing slash and query string', async () => {
      const response = await request(app.getHttpServer()).get(
        `${SWAGGER_RELATIVE_URL}/?urls.primaryName=v2`
      );
      expect(response.status).toEqual(200);
      expect(response.text).toContain('href="./swagger-ui.css"');
    });
  });

  describe('custom swagger options', () => {
    const CUSTOM_CSS = 'body { background-color: hotpink !important }';
    const CUSTOM_JS = '/foo.js';
    const CUSTOM_JS_STR = 'console.log("foo")';
    const CUSTOM_FAVICON = '/foo.ico';
    const CUSTOM_SITE_TITLE = 'Foo';
    const CUSTOM_CSS_URL = '/foo.css';

    beforeEach(async () => {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );

      SwaggerModule.setup('/', app, swaggerDocument, {
        customCss: CUSTOM_CSS,
        customJs: CUSTOM_JS,
        customJsStr: CUSTOM_JS_STR,
        customfavIcon: CUSTOM_FAVICON,
        customSiteTitle: CUSTOM_SITE_TITLE,
        customCssUrl: CUSTOM_CSS_URL,
        patchDocumentOnRequest<ExpressRequest, ExpressResponse>(
          req,
          res,
          document
        ) {
          return {
            ...document,
            info: {
              description: req.query.description
            }
          };
        }
      });

      await app.init();
    });

    it('should contain the custom css string', async () => {
      const response: Response = await request(app.getHttpServer()).get('/');
      expect(response.text).toContain(CUSTOM_CSS);
    });

    it('should source the custom js url', async () => {
      const response: Response = await request(app.getHttpServer()).get('/');
      expect(response.text).toContain(`script src='${CUSTOM_JS}'></script>`);
    });

    it('should contain the custom js string', async () => {
      const response: Response = await request(app.getHttpServer()).get('/');
      expect(response.text).toContain(CUSTOM_JS_STR);
    });

    it('should contain the custom favicon', async () => {
      const response: Response = await request(app.getHttpServer()).get('/');
      expect(response.text).toContain(
        `<link rel='icon' href='${CUSTOM_FAVICON}' />`
      );
    });

    it('should contain the custom site title', async () => {
      const response: Response = await request(app.getHttpServer()).get('/');
      expect(response.text).toContain(`<title>${CUSTOM_SITE_TITLE}</title>`);
    });

    it('should include the custom stylesheet', async () => {
      const response: Response = await request(app.getHttpServer()).get('/');
      expect(response.text).toContain(
        `<link href='${CUSTOM_CSS_URL}' rel='stylesheet'>`
      );
    });

    it('should patch the OpenAPI document', async () => {
      const response: Response = await request(app.getHttpServer()).get(
        '/swagger-ui-init.js?description=Custom%20Swagger%20description%20passed%20by%20query%20param'
      );
      expect(response.text).toContain(
        `"description": "Custom Swagger description passed by query param"`
      );
    });

    it('should patch the OpenAPI document based on path param of the swagger prefix', async () => {
      const app = await NestFactory.create<NestExpressApplication>(
        ApplicationModule,
        new ExpressAdapter(),
        { logger: false }
      );

      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );

      SwaggerModule.setup('/:customer/', app, swaggerDocument, {
        patchDocumentOnRequest<ExpressRequest, ExpressResponse>(
          req,
          res,
          document
        ) {
          return {
            ...document,
            info: {
              description: `${req.params.customer}'s API documentation`
            }
          };
        }
      });

      await app.init();

      const response: Response = await request(app.getHttpServer()).get(
        '/customer-1/swagger-ui-init.js'
      );

      await app.close();
      expect(response.text).toContain("customer-1's API documentation");
    });

    it('should not serve the document of another path param value below the swagger prefix', async () => {
      const app = await NestFactory.create<NestExpressApplication>(
        ApplicationModule,
        new ExpressAdapter(),
        { logger: false }
      );

      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );

      SwaggerModule.setup('/docs/:customer', app, swaggerDocument, {
        patchDocumentOnRequest<ExpressRequest, ExpressResponse>(
          req,
          res,
          document
        ) {
          return {
            ...document,
            info: {
              description: `${req.params.customer}'s API documentation`
            }
          };
        }
      });

      await app.init();

      const ownResponse: Response = await request(app.getHttpServer()).get(
        '/docs/customer-1/swagger-ui-init.js'
      );
      const otherResponse: Response = await request(app.getHttpServer()).get(
        '/docs/customer-1/customer-2/swagger-ui-init.js'
      );

      await app.close();
      expect(ownResponse.text).toContain("customer-1's API documentation");
      expect(otherResponse.status).toEqual(404);
    });

    it('should fetch the assets of a swagger prefix ending in a path param through the requested value', async () => {
      const app = await NestFactory.create<NestExpressApplication>(
        ApplicationModule,
        new ExpressAdapter(),
        { logger: false }
      );

      const swaggerDocument = SwaggerModule.createDocument(
        app,
        builder.build()
      );

      SwaggerModule.setup('/docs/:customer', app, swaggerDocument, {
        patchDocumentOnRequest<ExpressRequest, ExpressResponse>(
          req,
          res,
          document
        ) {
          return {
            ...document,
            info: {
              description: `${req.params.customer}'s API documentation`
            }
          };
        }
      });

      await app.init();

      const htmlResponse: Response = await request(app.getHttpServer()).get(
        '/docs/customer-1'
      );
      const [, initScriptUrl] = htmlResponse.text.match(
        /src="([^"]*swagger-ui-init\.js)"/
      );
      const initScriptResponse: Response = await request(
        app.getHttpServer()
      ).get(
        new URL(initScriptUrl, 'http://localhost/docs/customer-1').pathname
      );
      const quoteResponse: Response = await request(app.getHttpServer()).get(
        "/docs/customer'1"
      );

      await app.close();
      expect(htmlResponse.text).not.toContain(':customer');
      expect(initScriptUrl).toEqual('./customer-1/swagger-ui-init.js');
      expect(initScriptResponse.text).toContain(
        "customer-1's API documentation"
      );
      expect(quoteResponse.text).toContain(
        'src="./customer&#39;1/swagger-ui-init.js"'
      );
    });

    afterEach(async () => {
      await app.close();
    });
  });
});
