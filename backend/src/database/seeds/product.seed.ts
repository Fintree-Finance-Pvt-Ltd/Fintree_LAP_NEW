import { DataSource } from 'typeorm';
import { Product } from '../../modules/products/entities/product.entity';
import { User } from '../../modules/users/entities/user.entity';

const DEFAULT_PRODUCTS = [
  {
    name: 'Loan Against Property',
    code: 'LAP',
    description:
      'Secured loan backed by residential, commercial, or industrial property.',
  },
  {
    name: 'Unsecured Business Loan',
    code: 'UBL',
    description:
      'Collateral-free business loan for working capital and expansion.',
  },
];

export async function seedProducts(dataSource: DataSource) {
  console.log('Seeding products...');
  const productRepo = dataSource.getRepository(Product);
  const seeded: Product[] = [];

  for (const item of DEFAULT_PRODUCTS) {
    const existing = await productRepo.findOne({ where: { code: item.code } });
    if (existing) {
      seeded.push(existing);
    } else {
      seeded.push(
        await productRepo.save(
          productRepo.create({
            ...item,
            isActive: true,
          }),
        ),
      );
    }
  }

  const rmUser = await dataSource
    .getRepository(User)
    .findOne({ where: { mobile: '9999990005' }, relations: ['products'] });

  if (rmUser && (!rmUser.products || rmUser.products.length === 0)) {
    rmUser.products = seeded;
    await dataSource.getRepository(User).save(rmUser);
  }
}
