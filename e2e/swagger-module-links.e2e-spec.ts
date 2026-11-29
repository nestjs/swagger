import {
  All,
  Controller,
  Get,
  Module,
  Param,
  VersioningType
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DECORATORS } from '../lib/constants.js';
import {
  ApiDefaultGetter,
  ApiExcludeController,
  ApiLink,
  ApiOkResponse,
  ApiProperty,
  DocumentBuilder,
  SwaggerModule
} from '../lib/index.js';

describe('SwaggerModule response links', () => {
  class UserDto {
    @ApiProperty()
    id: string;
  }

  class AdminUserDto extends UserDto {}

  @Controller('users')
  class UsersController {
    @Get(':id')
    @ApiOkResponse({ type: UserDto })
    findOne() {}

    @Get(':userId/posts')
    @ApiLink({ from: UserDto, routeParam: 'userId' })
    listPosts(@Param('userId') userId: string) {}
  }

  @ApiExcludeController()
  @Controller('admin')
  class AdminController {
    @Get('billing/:userId')
    @ApiLink({ from: UserDto, routeParam: 'userId' })
    getBillingAccount(@Param('userId') userId: string) {}

    @Get('audit/:userId')
    @ApiLink({ from: AdminUserDto, routeParam: 'userId' })
    getAuditLog(@Param('userId') userId: string) {}
  }

  @Module({ controllers: [UsersController, AdminController] })
  class AppModule {}

  it('only links to operations that are in the document', async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    await app.init();
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build()
    );
    await app.close();

    const response = document.paths['/users/{id}'].get!.responses['200'];
    expect(
      Object.values((response as any).links).map(
        (link: any) => link.operationId
      )
    ).toEqual(['UsersController_listPosts']);
  });

  it('does not add the links of a subclass to its parent class', () => {
    const links = Reflect.getMetadata(DECORATORS.API_LINK, UserDto.prototype);

    expect(links.map((link: any) => link.method.name)).toEqual([
      'listPosts',
      'getBillingAccount'
    ]);
  });

  it('keeps links to multi-path, @All, and inherited base-controller routes across controllers', async () => {
    class MultiPathEntity {
      @ApiProperty()
      id: string;
    }

    class AllMethodEntity {
      @ApiProperty()
      id: string;
    }

    class InheritedEntity {
      @ApiProperty()
      id: string;
    }

    class PetDto {
      @ApiProperty()
      id: string;

      @ApiProperty({ link: () => MultiPathEntity })
      multiPathOwnerId: string;

      @ApiProperty({ link: () => AllMethodEntity })
      allMethodOwnerId: string;

      @ApiProperty({ link: () => InheritedEntity })
      inheritedOwnerId: string;
    }

    @Controller('pets')
    class PetsController {
      @Get(':id')
      @ApiOkResponse({ type: PetDto })
      getPet() {}
    }

    @Controller('multi-owners')
    class MultiOwnersController {
      @ApiDefaultGetter(MultiPathEntity, 'id')
      @Get([':id', 'by-id/:id'])
      getOwner() {}
    }

    @Controller('all-owners')
    class AllOwnersController {
      @ApiDefaultGetter(AllMethodEntity, 'id')
      @All(':id')
      getOwner() {}
    }

    class BaseInheritedOwnersController {
      @ApiDefaultGetter(InheritedEntity, 'id')
      @Get(':id')
      getOwner() {}

      @Get(':id/pets')
      @ApiLink({
        from: PetDto,
        fromField: 'inheritedOwnerId',
        routeParam: 'id'
      })
      getPetsByOwner() {}
    }

    @Controller({ path: 'inherited-owners', version: '1' })
    class InheritedOwnersController extends BaseInheritedOwnersController {}

    @ApiExcludeController()
    @Controller('excluded-inherited-owners')
    class ExcludedInheritedOwnersController extends BaseInheritedOwnersController {}

    @Module({
      controllers: [
        PetsController,
        MultiOwnersController,
        AllOwnersController,
        InheritedOwnersController,
        ExcludedInheritedOwnersController
      ]
    })
    class LinksAppModule {}

    const app = await NestFactory.create(LinksAppModule, { logger: false });
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build()
    );
    await app.close();

    const response = document.paths['/pets/{id}'].get!.responses['200'] as any;
    expect(response.links).toEqual({
      MultiOwnersController_getOwner_from_multiPathOwnerId: {
        operationId: 'MultiOwnersController_getOwner[0]',
        parameters: {
          id: '$response.body#/multiPathOwnerId'
        }
      },
      AllOwnersController_getOwner_from_allMethodOwnerId: {
        operationId: 'AllOwnersController_getOwner_get',
        parameters: {
          id: '$response.body#/allMethodOwnerId'
        }
      },
      InheritedOwnersController_getOwner_from_inheritedOwnerId: {
        operationId: 'InheritedOwnersController_getOwner_v1',
        parameters: {
          id: '$response.body#/inheritedOwnerId'
        }
      },
      InheritedOwnersController_getPetsByOwner_from_inheritedOwnerId: {
        operationId: 'InheritedOwnersController_getPetsByOwner_v1',
        parameters: {
          id: '$response.body#/inheritedOwnerId'
        }
      }
    });
  });

  it('drops an ambiguous base-controller getter link when multiple controllers inherit it', async () => {
    class SharedEntity {
      @ApiProperty()
      id: string;
    }

    class ConsumerDto {
      @ApiProperty({ link: () => SharedEntity })
      sharedId: string;
    }

    class BaseSharedController {
      @ApiDefaultGetter(SharedEntity, 'id')
      @Get(':id')
      getShared() {}
    }

    @Controller('shared-a')
    class SharedAController extends BaseSharedController {}

    @Controller('shared-b')
    class SharedBController extends BaseSharedController {}

    @Controller('consumers')
    class ConsumersController {
      @Get(':id')
      @ApiOkResponse({ type: ConsumerDto })
      getConsumer() {}
    }

    @Module({
      controllers: [SharedAController, SharedBController, ConsumersController]
    })
    class AmbiguousAppModule {}

    const app = await NestFactory.create(AmbiguousAppModule, {
      logger: false
    });
    await app.init();
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build()
    );
    await app.close();

    const response = document.paths['/consumers/{id}'].get!.responses[
      '200'
    ] as any;
    expect(response.links).toBeUndefined();
  });

  it('resolves a base-controller getter when another subclass overrides the handler', async () => {
    class ItemEntity {
      @ApiProperty()
      id: string;
    }

    class ItemConsumerDto {
      @ApiProperty({ link: () => ItemEntity })
      itemId: string;
    }

    class BaseItemsController {
      @ApiDefaultGetter(ItemEntity, 'id')
      @Get(':id')
      getItem() {}
    }

    @Controller('items')
    class ItemsController extends BaseItemsController {}

    @Controller('custom-items')
    class CustomItemsController extends BaseItemsController {
      @Get(':id')
      override getItem() {}
    }

    @Controller('item-consumers')
    class ItemConsumersController {
      @Get(':id')
      @ApiOkResponse({ type: ItemConsumerDto })
      getConsumer() {}
    }

    @Module({
      controllers: [
        ItemConsumersController,
        ItemsController,
        CustomItemsController
      ]
    })
    class OverrideAppModule {}

    const app = await NestFactory.create(OverrideAppModule, { logger: false });
    await app.init();
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build()
    );
    await app.close();

    const response = document.paths['/item-consumers/{id}'].get!.responses[
      '200'
    ] as any;
    expect(response.links).toEqual({
      ItemsController_getItem_from_itemId: {
        operationId: 'ItemsController_getItem',
        parameters: {
          id: '$response.body#/itemId'
        }
      }
    });
  });
});
