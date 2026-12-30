import { Readable } from 'stream';

export interface Address {
  city: string;
}

export type Label = {
  text: string;
};

export class ItemDto {
  name: string;
}

class InternalDto {
  name: string;
}

interface InternalAddress {
  city: string;
}

export enum Channel {
  Web = 'web'
}

export enum Status {
  Open = 'open',
  Closed = 'closed'
}

enum InternalStatus {
  Open = 'open',
  Closed = 'closed'
}

export class Page<T> {
  items: T[];
}

export type ItemPage = Page<ItemDto>;

export class ParamsDto {
  constructor(
    public name: string,
    public internals: InternalDto[]
  ) {}
}

export class OrderDto {
  item: ItemDto;
  items: ItemDto[];
  address: Address;
  addresses: Address[];
  label: Label;
  internalAddress: InternalAddress;
  internalAddresses: InternalAddress[];
  internal: InternalDto;
  internals: InternalDto[];
  lazyInternal: Promise<InternalDto>;
  page: ItemPage;
  pages: ItemPage[];
  channels: Channel[];
  open: Status.Open;
  opens: Status.Open[];
  internalOpen: InternalStatus.Open;
  internalOpens: InternalStatus.Open[];
  attachment: Readable;
}
