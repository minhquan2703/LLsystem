import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const MAX_INDEX = 9999;

@Injectable()
export class ParseIndexPipe implements PipeTransform<string, number> {
    transform(value: string): number {
        if (!/^\d+$/.test(value)) {
            throw new BadRequestException('Validation failed (numeric string is expected)');
        }
        const index = Number(value);
        if (index > MAX_INDEX) {
            throw new BadRequestException('Validation failed (index out of range)');
        }
        return index;
    }
}
