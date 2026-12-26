export const unnamedTypeDtoText = `
export class PageDto<T> {
    cursor: T;
    items: T[];
    rows?: T[][];
}

export class ReportDto {
    page: PageDto<string>;
    pages: PageDto<string>[] | null;
    labels: Map<string, string>;
    filter: { tags: Set<string> };
    @ApiProperty()
    decorated: PageDto<string>;
    constructor(public readonly bytes: Uint8Array) {}
}
`;

export const unnamedTypeDtoTextTranspiled = `import * as openapi from "@nestjs/swagger";
export class PageDto {
    static _OPENAPI_METADATA_FACTORY() {
        return { cursor: { required: true, type: () => Object }, items: { required: true, type: () => [Object] }, rows: { required: false, type: () => [[Object]] } };
    }
}
export class ReportDto {
    constructor(bytes) {
        this.bytes = bytes;
    }
    static _OPENAPI_METADATA_FACTORY() {
        return { page: { required: true, type: () => Object }, pages: { required: true, nullable: true, type: () => [Object] }, labels: { required: true, type: () => Object }, filter: { required: true, type: () => ({ tags: { required: true, type: () => Object } }) }, decorated: { required: true }, bytes: { required: true, type: () => Object } };
    }
}
__decorate([
    ApiProperty()
], ReportDto.prototype, "decorated", void 0);
`;
