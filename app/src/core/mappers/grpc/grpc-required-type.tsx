export enum GrpcRequiredType {
    Int = 'int32',
    Float = 'float',
    // В protobuf нет типа decimal — точные дробные числа передаются строкой.
    Decimal = 'string',
    String = 'string',
    Boolean = 'bool',
    Date = 'google.protobuf.Timestamp',
    DateTime = 'google.protobuf.Timestamp',
    Guid = 'string',
    Class = 'class',
    Enum = 'enum'
}