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
  attachment: Readable;
}
