import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { ListeningLesson } from './listening-lesson.entity';
import { DictationSummary } from '../listening.types';
import type { BlankRange, Difficulty } from '../gap-selector';

export type DictationMode = 'immediate' | 'revise';
export type DictationSessionStatus = 'in_progress' | 'completed';

@Entity('dictation_sessions')
@Index(['userId', 'lessonId'], { unique: true, where: `"status" = 'in_progress'` })
@Index(['userId', 'status'])
export class DictationSession {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ type: 'varchar' })
    userId: string;

    @Column()
    lessonId: number;

    @ManyToOne(() => ListeningLesson, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'lessonId' })
    lesson: ListeningLesson;

    @Column({ type: 'varchar', length: 20, default: 'revise' })
    mode: DictationMode;

    @Column({ type: 'varchar', length: 20, default: 'in_progress' })
    status: DictationSessionStatus;

    @Column({ type: 'int', default: 0 })
    currentIdx: number;

    @Column({ type: 'varchar', length: 10, default: 'full' })
    difficulty: Difficulty;

    @Column({ type: 'jsonb', nullable: true })
    blanks: Record<string, BlankRange[]> | null;

    @Column({ type: 'float', nullable: true })
    finalAccuracy: number | null;

    @Column({ type: 'jsonb', nullable: true })
    summary: DictationSummary | null;

    @CreateDateColumn({ type: 'timestamptz' })
    startedAt: Date;

    @UpdateDateColumn({ type: 'timestamptz' })
    updatedAt: Date;

    @Column({ type: 'timestamptz', nullable: true })
    completedAt: Date | null;
}
