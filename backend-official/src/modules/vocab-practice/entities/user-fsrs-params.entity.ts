import { Column, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

//tham số FSRS theo từng người dùng; mặc định là bộ tham số chung, sau này thay bằng tham số tối ưu từ review_logs
@Entity('user_fsrs_params')
@Unique(['userId'])
export class UserFsrsParams {
    @PrimaryGeneratedColumn()
    id: number;

    @Column()
    userId: string;

    @Column({ type: 'jsonb' })
    weights: number[];

    //xác suất nhớ mong muốn khi đến hạn ôn
    @Column({ type: 'float', default: 0.9 })
    desiredRetention: number;

    @UpdateDateColumn()
    updatedAt: Date;
}
