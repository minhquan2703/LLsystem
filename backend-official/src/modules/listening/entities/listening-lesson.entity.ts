import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type ListeningLessonStatus = 'draft' | 'published';

@Entity('listening_lessons')
export class ListeningLesson {
    @PrimaryGeneratedColumn()
    id: number;

    @Index({ unique: true })
    @Column({ type: 'varchar', length: 120 })
    key: string;

    @Column({ type: 'varchar', length: 255 })
    title: string;

    @Column({ type: 'int' })
    section: number;

    @Column({ type: 'varchar', length: 40, nullable: true })
    level: string | null;

    @Column({ type: 'varchar', length: 60 })
    source: string;

    @Column({ type: 'varchar', length: 60 })
    license: string;

    @Column({ type: 'varchar', length: 255 })
    audioPath: string;

    @Column({ type: 'int' })
    durationMs: number;

    @Column({ type: 'int' })
    segmentCount: number;

    @Column({ type: 'int' })
    wordCount: number;

    @Column({ type: 'varchar', length: 20, default: 'published' })
    status: ListeningLessonStatus;

    @CreateDateColumn({ type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ type: 'timestamptz' })
    updatedAt: Date;
}
