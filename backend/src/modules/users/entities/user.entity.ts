import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Country } from '../../hierarchy/entities/country.entity';
import { State } from '../../hierarchy/entities/state.entity';
import { Role } from '../../roles/entities/role.entity';
import { Product } from '../../products/entities/product.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ length: 120 })
  name: string;

  @Column({ name: 'partnerId', type: 'bigint', unsigned: true, nullable: true })
  partnerId: number | null;

  @Column({ length: 20, unique: true })
  mobile: string;

  @Column({ type: 'varchar', length: 180, unique: true, nullable: true })
  email?: string | null;

  @Column({ name: 'password_hash', length: 255 })
  passwordHash: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  location?: string | null;

  @Column({ name: 'selfie_url', type: 'varchar', length: 500, nullable: true })
  selfieUrl?: string | null;

  @Column({ name: 'selfie_captured_at', type: 'datetime', precision: 6, nullable: true })
  selfieCapturedAt?: Date | null;

  @Index('IDX_users_country_id')
  @Column({ name: 'country_id', type: 'bigint', unsigned: true, nullable: true })
  countryId?: number | null;

  @ManyToOne(() => Country, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'country_id' })
  country?: Country | null;

  @Index('IDX_users_state_id')
  @Column({ name: 'state_id', type: 'bigint', unsigned: true, nullable: true })
  stateId?: number | null;

  @ManyToOne(() => State, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'state_id' })
  state?: State | null;

  @Index('IDX_users_reporting_to')
  @Column({ name: 'reporting_to', type: 'bigint', unsigned: true, nullable: true })
  reportingTo?: number | null;

  @ManyToOne(() => User, (user) => user.subordinates, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reporting_to' })
  manager?: User | null;

  @OneToMany(() => User, (user) => user.manager)
  subordinates?: User[];

  @Column({ default: true })
  isActive: boolean;

  @Column({ name: 'is_login_locked', default: false })
  isLoginLocked: boolean;

  @Column({ name: 'locked_reason', type: 'varchar', length: 255, nullable: true })
  lockedReason?: string | null;

  @Column({ name: 'locked_at', type: 'datetime', precision: 6, nullable: true })
  lockedAt?: Date | null;

  @Column({ name: 'locked_attendance_id', type: 'bigint', unsigned: true, nullable: true })
  lockedAttendanceId?: number | null;

  @ManyToMany(() => Role, (role) => role.users)
  @JoinTable({ name: 'user_roles' })
  roles: Role[];

  @ManyToMany(() => Product, (product) => product.users)
  @JoinTable({
    name: 'user_products',
    joinColumn: { name: 'user_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'product_id', referencedColumnName: 'id' },
  })
  products?: Product[];

  @CreateDateColumn({ name: 'created_at', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', precision: 6 })
  updatedAt: Date;

  @Column({ name: 'created_by', type: 'bigint', unsigned: true, nullable: true })
  createdBy?: number;

  @Column({ name: 'updated_by', type: 'bigint', unsigned: true, nullable: true })
  updatedBy?: number;
}
