import { IsIn, IsOptional } from 'class-validator';

export class StartSessionDto {
    @IsOptional()
    @IsIn(['immediate', 'revise'])
    mode?: 'immediate' | 'revise';

    @IsOptional()
    @IsIn(['gap', 'full'])
    difficulty?: 'gap' | 'full';
}
