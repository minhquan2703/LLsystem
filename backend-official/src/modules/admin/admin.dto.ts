import { Transform, TransformFnParams } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { blankToNull, trimValue } from '@/modules/users/dto/create-user.dto';

const cleanList = ({ value }: TransformFnParams) =>
    Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : value;

export class QuestionDto {
    @IsInt()
    @Min(1)
    @Max(3)
    part: number;

    @Transform(trimValue)
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    topic: string;

    @Transform(trimValue)
    @IsString()
    @IsNotEmpty()
    @MaxLength(1000)
    questionText: string;

    @Transform(cleanList)
    @IsOptional()
    @IsArray()
    @ArrayMaxSize(10)
    @IsString({ each: true })
    cueCardPoints?: string[] | null;

    @IsOptional()
    @IsInt()
    @Min(0)
    orderIndex?: number;
}

export class SenseDto {
    @Transform(blankToNull)
    @IsOptional()
    @IsString()
    @MaxLength(20)
    pos?: string | null;

    @Transform(trimValue)
    @IsString()
    @IsNotEmpty()
    @MaxLength(1000)
    glossEn: string;

    @Transform(blankToNull)
    @IsOptional()
    @IsString()
    @MaxLength(1000)
    glossVi?: string | null;

    @Transform(cleanList)
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    synonyms?: string[];

    @Transform(cleanList)
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    contextTags?: string[];

    @IsOptional()
    @IsIn(['obvious', 'academic'])
    tier?: 'obvious' | 'academic';

    @Transform(blankToNull)
    @IsOptional()
    @IsString()
    @MaxLength(1000)
    exampleEn?: string | null;
}

export class WordDto extends SenseDto {
    @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
    @IsString()
    @IsNotEmpty()
    @MaxLength(80)
    lemma: string;

    @Transform(blankToNull)
    @IsOptional()
    @IsString()
    @MaxLength(20)
    level?: string | null;
}

export class LessonDto {
    @Transform(trimValue)
    @IsOptional()
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    title?: string;

    @IsOptional()
    @IsIn(['draft', 'published'])
    status?: 'draft' | 'published';
}
