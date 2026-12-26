const fs = require('node:fs');
for (const [file, functions] of Object.entries({
  clients: { update_client: 10 }, settings: { update_settings: 10 },
  projects: { update_project: 9, update_milestone: 7, update_task: 5, update_deployment: 11 },
  invoices: { update_invoice: 8 },
})) {
  const path = `apps/api/src/routes/${file}.rs`;
  let text = fs.readFileSync(path, 'utf8');
  for (const [name, max] of Object.entries(functions)) {
    const start = text.indexOf(`pub async fn ${name}(`);
    let end = text.indexOf('\npub async fn ', start + 1); if(end < 0) end = text.length;
    let i = max;
    const body = text.slice(start, end).replace(/CASE WHEN \d+ THEN (\$\d+) ELSE/g, (_, value) => `CASE WHEN $${++i} THEN ${value} ELSE`);
    text = text.slice(0, start) + body + text.slice(end);
  }
  fs.writeFileSync(path, text);
}
