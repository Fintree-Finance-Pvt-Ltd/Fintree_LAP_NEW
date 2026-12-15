import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class ReassignLeadsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fromRmId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  toRmId: number;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  applicationIds?: number[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
