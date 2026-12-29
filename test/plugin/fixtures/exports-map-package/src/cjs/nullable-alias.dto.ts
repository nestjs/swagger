import { Locale, Region } from '@acme/shared/locale';

type None = null | undefined;

export class NullableAliasDto {
  region?: Region | None;
  regions?: Region[] | None;
  nullableRegions?: (Region | null)[];
  locale?: Locale | None;
  locales?: Locale[] | None;
}
