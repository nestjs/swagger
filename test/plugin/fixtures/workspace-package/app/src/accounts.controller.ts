import { Controller, Get } from '@nestjs/common';
import { Observable, of } from 'rxjs';
import { Account } from '@fixture/shared/messages';

@Controller('accounts')
export class AccountsController {
  @Get()
  async findAll(): Promise<Account[]> {
    return [];
  }

  @Get(':id')
  findOne(): Observable<Account> {
    return of(new Account());
  }
}
