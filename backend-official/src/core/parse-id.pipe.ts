import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const MAX_INT32 = 2_147_483_647;

//id tự tăng của PostgreSQL là int32: số lớn hơn sẽ làm truy vấn lỗi 500, nên chặn ngay ở đầu vào bằng lỗi 400 rõ ràng
@Injectable()
export class ParseIdPipe implements PipeTransform<string, number> {
    transform(value: string): number {
        if (!/^\d+$/.test(value)) {
            throw new BadRequestException('Validation failed (numeric string is expected)');
        }
        const id = Number(value);
        if (id < 1 || id > MAX_INT32) {
            throw new BadRequestException('Validation failed (id out of range)');
        }
        return id;
    }
}
