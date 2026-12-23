// Junta todas as páginas da agenda e mantém só os campos que o app usa
const CAMPOS = [
  'id', 'jobId', 'whenDdMmYyyy', 'whenTimeFrom', 'whenTimeTo', 'moment', 'locationName', 'lat', 'lng',
  'customerName', 'phone', 'jobTitle', 'jobCode', 'jobDescription', 'amountToBePaidInCents', 'finished', 'jobFinished',
];
const visits = [];
for (const item of $input.all()) {
  const b = item.json;
  if (!b || b.success === false || !b.data || !Array.isArray(b.data.visits)) {
    throw new Error("Resposta inesperada da agenda (token vencido?): " + JSON.stringify(b).slice(0, 300));
  }
  for (const v of b.data.visits) {
    const m = {};
    for (const c of CAMPOS) if (v[c] !== undefined) m[c] = v[c];
    if (v.address) m.address = { fullAddress: v.address.fullAddress, complement: v.address.complement };
    if (v.assignedEmployee) m.assignedEmployee = { id: v.assignedEmployee.id, name: v.assignedEmployee.name };
    visits.push(m);
  }
}
return [{ json: { success: true, data: { visits } } }];
