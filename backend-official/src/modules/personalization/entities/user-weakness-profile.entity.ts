import { Column, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

export type WeaknessDimension = 'speaking_criterion' | 'vocab_topic' | 'vocab_sense';

//hồ sơ điểm yếu: trung bình động theo hàm mũ của điểm chuẩn hóa (0–1) cho từng chiều
//  speaking_criterion: key = fluency | lexical | grammar | pronunciation
//  vocab_topic:        key = tên chủ đề (contextTag của nghĩa từ)
//  vocab_sense:        key = id nghĩa từ
@Entity('user_weakness_profile')
@Unique(['userId', 'dimension', 'key'])
export class UserWeaknessProfile {
    @PrimaryGeneratedColumn()
    id: number;

    @Column()
    userId: string;

    @Column({ type: 'varchar', length: 30 })
    dimension: WeaknessDimension;

    @Column({ type: 'varchar', length: 100 })
    key: string;

    //điểm trung bình động, 0 = rất yếu, 1 = rất tốt
    @Column({ type: 'float' })
    score: number;

    //số lần quan sát, dùng để biết kết luận có đủ dữ liệu hay chưa
    @Column({ type: 'int', default: 0 })
    observations: number;

    @UpdateDateColumn()
    updatedAt: Date;
}
