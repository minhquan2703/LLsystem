import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ unique: true })
  email: string;

  @Column({ select: false })
  password: string;

  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  address: string;

  @Column({ nullable: true })
  image: string;

  @Column({ default: 'USER' })
  role: string;

  @Column({ default: 'LOCAL' })
  accountType: string;

  @Column({ default: 'en' })
  learnLang: string;

  @Column({ default: 'vi' })
  transLang: string;

  @Column({ type: 'int', nullable: true })
  hskLevel: number | null;

  @Column({ default: false })
  isActive: boolean;

  @Column({ type: 'varchar', nullable: true, select: false })
  codeId: string | null;

  @Column({ type: 'timestamptz', nullable: true, select: false })
  codeExpired: Date | null;

  @Column({ type: 'int', default: 0, select: false })
  codeAttempts: number;

  @Column({ default: false })
  isLocked: boolean;

  @Column({ type: 'float', nullable: true })
  targetBand: number | null;

  @Column({ type: 'date', nullable: true })
  examDate: string | null;

  //self-rated level, decides the study plan
  @Column({ type: 'float', nullable: true })
  currentBand: number | null;

  @Column({ default: false })
  reminderEnabled: boolean;

  @Column({ type: 'date', nullable: true })
  lastRemindedOn: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
