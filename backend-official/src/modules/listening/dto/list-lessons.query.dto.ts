import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListLessonsQueryDto {
    @IsOptional()
    @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
    @IsInt()
    @Min(1)
    @Max(4)
    section?: number;

    @IsOptional()
    @IsString()
    @MaxLength(80)
    q?: string;
}
