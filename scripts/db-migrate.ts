import './_env';
import { readFileSync } from 'node:fs';
import { closeDb, withTransaction } from '@/lib/db';

async function main() {
  const schema = readFileSync('db/schema.sql', 'utf8');
  await withTransaction((tx) => tx.query(schema));
  console.log('✔ db/schema.sql applied');
}

main()
  .catch((error) => {
    console.error('✖ Migration failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
