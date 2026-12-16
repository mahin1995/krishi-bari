import './_env';
import { closeDb, db } from '@/lib/db';
import { exportCatalogToJson } from '@/lib/product-repo';

exportCatalogToJson(db)
  .then(({ products }) => console.log(`✔ Exported ${products} products to data/products/*.json`))
  .catch((error) => {
    console.error('✖ Export failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
