import { Type } from "../../models";
import { GrpcRequiredType } from "./grpc-required-type";

export const GrpcRequiredTypeDict: {[key in Type]: GrpcRequiredType} = {
    [Type.Number]: GrpcRequiredType.Int,
    [Type.Float]: GrpcRequiredType.Float,
    [Type.Decimal]: GrpcRequiredType.Decimal,
    [Type.String]: GrpcRequiredType.String,
    [Type.Bool]: GrpcRequiredType.Boolean,
    [Type.DateTime]: GrpcRequiredType.DateTime,
    [Type.Date]: GrpcRequiredType.Date,
    [Type.Guid]: GrpcRequiredType.Guid,
    [Type.Enum]: GrpcRequiredType.Enum,
    [Type.Class]: GrpcRequiredType.Class
}