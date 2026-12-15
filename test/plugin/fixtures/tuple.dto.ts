export const tupleDtoText = `
export class TupleDto {
    coordinates: [number, number];
    named?: readonly [lat: number, lng: number];
    range: [Date, Date?];
    polygon: [number, number][];
    mixed: [string, number];
}
`;

export const tupleDtoTextTranspiled = `import * as openapi from "@nestjs/swagger";
export class TupleDto {
    static _OPENAPI_METADATA_FACTORY() {
        return { coordinates: { required: true, type: () => [Number] }, named: { required: false, type: () => [Number] }, range: { required: true, type: () => [Date] }, polygon: { required: true, type: () => [[Number]] }, mixed: { required: true, type: () => [Object] } };
    }
}
`;
