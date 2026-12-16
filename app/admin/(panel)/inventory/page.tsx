import { adjustStockAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { pct, tk } from '@/lib/admin/format';
import { getInventory } from '@/lib/services/reports';

export default async function InventoryPage() {
  const items = await getInventory();
  const stockValue = items.reduce((s, i) => s + i.stockValue, 0);
  return (
    <>
      <h1>Inventory</h1>
      <p className="muted">Low-stock rows are highlighted. Stock value at average cost: <strong>{tk(stockValue)}</strong>. Stock rises through purchases and falls when orders are confirmed; use Adjust for damage or count corrections.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Product</th><th className="num">Stock</th><th className="num">Avg cost</th><th className="num">Selling</th><th className="num">Profit/unit</th><th className="num">Margin</th><th>Adjust stock (+/−)</th></tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id} className={[p.lowStock && p.active ? 'low' : '', p.active ? '' : 'inactive'].join(' ').trim() || undefined}>
                <td>{p.name}{p.lowStock && p.active && <> <span className="badge low">low</span></>}{!p.active && ' (hidden)'}</td>
                <td className="num">{p.stockQty}</td>
                <td className="num">{tk(p.avgCostPrice)}</td><td className="num">{tk(p.sellingPrice)}</td>
                <td className="num">{tk(p.profitPerUnit)}</td><td className="num">{pct(p.marginPct)}</td>
                <td>
                  <ActionForm action={adjustStockAction} className="inline-form">
                    <input type="hidden" name="id" value={p.id} />
                    <input name="delta" type="number" step={1} required placeholder="e.g. -2" aria-label={`Adjust ${p.name}`} />
                    <input name="note" placeholder="Reason" maxLength={200} style={{ width: 120 }} aria-label="Reason" />
                    <SubmitButton className="btn small">Apply</SubmitButton>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
