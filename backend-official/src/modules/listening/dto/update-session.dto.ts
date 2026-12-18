import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export class UpdateSessionDto {
    @IsOptional()
    @IsIn(['immediate', 'revise'])
    mode?: 'immediate' | 'revise';

    @IsOptional()
    @IsIn(['gap', 'full'])
    difficulty?: 'gap' | 'full';

    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(9999)
    currentIdx?: number;
}
