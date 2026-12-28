export enum GrpcNoRequiredType {
    Int = 'google.protobuf.Int32Value',
    Float = 'google.protobuf.FloatValue',
    // В protobuf нет типа decimal — точные дробные числа передаются строкой.
    Decimal = 'google.protobuf.StringValue',
    String = 'google.protobuf.StringValue',
    Boolean = 'google.protobuf.BoolValue',
    Date = 'google.protobuf.Timestamp',
    DateTime = 'google.protobuf.Timestamp',
    Guid = 'google.protobuf.StringValue',
    Class = 'class',
    Enum = 'enum'
}