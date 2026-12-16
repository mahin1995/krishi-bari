import './_env';
import { closeDb, withTransaction } from '@/lib/db';
import { readCategoriesFromJson, readDeliveryZonesFromJson, readProductsFromJson } from '@/lib/product-json';
import { upsertCatalog } from '@/lib/product-repo';

async function main() {
  const [categories, products, zones] = await Promise.all([
    readCategoriesFromJson(), readProductsFromJson(), readDeliveryZonesFromJson(),
  ]);
  await withTransaction((tx) => upsertCatalog(tx, { categories, products, zones }));
  console.log(`✔ Seeded ${categories.length} categories, ${products.length} products, ${zones.length} delivery zones`);
}

main()
  .catch((error) => {
    console.error('✖ Seed failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
