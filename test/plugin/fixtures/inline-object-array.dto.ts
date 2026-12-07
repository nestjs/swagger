export const inlineObjectArrayDtoText = `
export class InlineObjectArrayDto {
    generic: Array<{ sku: string; qty: number }>;
    readonlyArray: readonly { sku: string }[];
    readonlyGeneric: ReadonlyArray<{ sku: string }>;
    nullable: Array<{ sku: string }> | null;
}
`;

export const inlineObjectArrayDtoTextTranspiled = `import * as openapi from "@nestjs/swagger";
export class InlineObjectArrayDto {
    static _OPENAPI_METADATA_FACTORY() {
        return { generic: { required: true, type: () => [({ sku: { required: true, type: () => String }, qty: { required: true, type: () => Number } })] }, readonlyArray: { required: true, type: () => [({ sku: { required: true, type: () => String } })] }, readonlyGeneric: { required: true, type: () => [({ sku: { required: true, type: () => String } })] }, nullable: { required: true, type: () => [({ sku: { required: true, type: () => String } })], nullable: true } };
    }
}
`;
