import { DataSource } from 'typeorm';
import { RoleCode } from '../../common/enums/role.enum';
import { hashPassword } from '../../common/utils/hash.util';
import { Permission } from '../../modules/permissions/entities/permission.entity';
import { Role } from '../../modules/roles/entities/role.entity';
import { User } from '../../modules/users/entities/user.entity';

interface SeedUserDef {
  name: string;
  mobile: string;
  email: string;
  code: RoleCode;
  countryId?: number;
  stateId?: number;
  managerMobile?: string;
}

const users: SeedUserDef[] = [
  { name: 'Admin', mobile: '9999990001', email: 'admin@fintree.in', code: RoleCode.ADMIN },
  { name: 'Maharashtra State Head', mobile: '9999990002', email: 'state.head@fintree.in', code: RoleCode.STATE_HEAD, countryId: 1, stateId: 1 },
  { name: 'Mumbai Cluster Manager', mobile: '9999990003', email: 'cluster.manager@fintree.in', code: RoleCode.CLUSTER_MANAGER, countryId: 1, stateId: 1, managerMobile: '9999990002' },
  { name: 'BM', mobile: '9999990004', email: 'bm@fintree.in', code: RoleCode.BM, countryId: 1, stateId: 1, managerMobile: '9999990003' },
  { name: 'RM', mobile: '9999990005', email: 'rm@fintree.in', code: RoleCode.RM, countryId: 1, stateId: 1, managerMobile: '9999990004' },
  { name: 'CM', mobile: '9999990006', email: 'cm@fintree.in', code: RoleCode.CM, countryId: 1, stateId: 1 },
  { name: 'Credit Maker', mobile: '9999990007', email: 'credit.maker@fintree.in', code: RoleCode.CREDIT_MAKER },
  { name: 'Credit Checker', mobile: '9999990008', email: 'credit.checker@fintree.in', code: RoleCode.CREDIT_CHECKER },
  { name: 'Legal', mobile: '9999990009', email: 'legal@fintree.in', code: RoleCode.LEGAL },
  { name: 'Valuation', mobile: '9999990010', email: 'valuation@fintree.in', code: RoleCode.VALUATION },
  { name: 'Sanction', mobile: '9999990011', email: 'sanction@fintree.in', code: RoleCode.SANCTION },
  { name: 'Ops Maker', mobile: '9999990012', email: 'ops.maker@fintree.in', code: RoleCode.OPS_MAKER },
  { name: 'Ops Head', mobile: '9999990013', email: 'ops.head@fintree.in', code: RoleCode.OPS_HEAD },
  { name: 'Ops Checker', mobile: '9999990014', email: 'ops.checker@fintree.in', code: RoleCode.OPS_CHECKER },
  { name: 'LMS', mobile: '9999990015', email: 'lms@fintree.in', code: RoleCode.LMS },
  { name: 'Collection', mobile: '9999990016', email: 'collection@fintree.in', code: RoleCode.COLLECTION },
];

export async function seedUsers(dataSource: DataSource) {
  console.log('Seeding users...');
  const userRepo = dataSource.getRepository(User);
  const roleRepo = dataSource.getRepository(Role);
  const permissions = await dataSource.getRepository(Permission).find();

  for (const role of await roleRepo.find()) {
    role.permissions = permissions;
    await roleRepo.save(role);
  }

  const passwordHash = await hashPassword('Password@123');

  for (const def of users) {
    const role = await roleRepo.findOneByOrFail({ code: def.code });
    const existing =
      (await userRepo.findOne({ where: { mobile: def.mobile }, relations: ['roles'] })) ??
      (await userRepo.findOne({ where: { email: def.email }, relations: ['roles'] }));

    let reportingTo: number | null = null;
    if (def.managerMobile) {
      const manager = await userRepo.findOne({ where: { mobile: def.managerMobile } });
      reportingTo = manager ? Number(manager.id) : null;
    }

    const user =
      existing ??
      userRepo.create({
        name: def.name,
        mobile: def.mobile,
        email: def.email,
        passwordHash,
      });

    user.mobile = def.mobile;
    user.countryId = def.countryId ?? user.countryId ?? null;
    user.stateId = def.stateId ?? user.stateId ?? null;
    user.reportingTo = reportingTo ?? user.reportingTo ?? null;
    user.roles = [role];
    await userRepo.save(user);
  }
}
