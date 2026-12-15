export const positiveNegativeDtoText = `
import { IsNegative, IsPositive, Max, Min } from 'class-validator';

export class PriceDto {
    @IsPositive()
    price: number;
    @IsNegative()
    debt: number;
    @IsPositive()
    @Min(5)
    atLeastFive: number;
    @Max(-10)
    @IsNegative()
    atMostMinusTen: number;
    @ApiProperty({ minimum: 3 })
    @IsPositive()
    declared: number;
}
`;

export const positiveNegativeDtoTextTranspiled = `import * as openapi from "@nestjs/swagger";
import { IsNegative, IsPositive, Max, Min } from 'class-validator';
export class PriceDto {
    static _OPENAPI_METADATA_FACTORY() {
        return { price: { required: true, type: () => Number, minimum: 0, exclusiveMinimum: true }, debt: { required: true, type: () => Number, maximum: 0, exclusiveMaximum: true }, atLeastFive: { required: true, type: () => Number, minimum: 5 }, atMostMinusTen: { required: true, type: () => Number, maximum: -10 }, declared: { required: true, type: () => Number } };
    }
}
__decorate([
    IsPositive()
], PriceDto.prototype, "price", void 0);
__decorate([
    IsNegative()
], PriceDto.prototype, "debt", void 0);
__decorate([
    IsPositive(),
    Min(5)
], PriceDto.prototype, "atLeastFive", void 0);
__decorate([
    Max(-10),
    IsNegative()
], PriceDto.prototype, "atMostMinusTen", void 0);
__decorate([
    ApiProperty({ minimum: 3 }),
    IsPositive()
], PriceDto.prototype, "declared", void 0);
`;
